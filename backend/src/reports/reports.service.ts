import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, open, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Writable } from 'node:stream';
import {
  Inject,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import ExcelJS from 'exceljs';
import { PinoLogger } from 'nestjs-pino';
import { AuditService } from '#src/audit/audit.service.js';
import type { ReportType } from '#src/authz/subjects.js';
import { ApiException } from '#src/common/api-error.js';
import { PrismaClient } from '#src/generated/prisma/client.js';
import { VehicleComplianceRegistry } from '#src/vehicles/vehicle-compliance.registry.js';
import { reportSheets } from './report-sheets.js';
import type { ReportFilters, ReportSheet } from './report-sheets.js';

const ROW_LIMIT = 50_000;
const PREVIEW_LIMIT = 20;
const EXPORT_BATCH_SIZE = 2_500;
const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function capCellText<T>(cell: T) {
  return typeof cell === 'string' ? cell.slice(0, 32_767) : cell;
}

/**
 * Writes each sheet a batch at a time, so the event loop serves other
 * requests between batches instead of stalling for the whole export (#171).
 * Returns the data row count across all sheets.
 */
async function writeWorkbook(
  output: Writable,
  sheets: ReportSheet[],
  filterRows: string[][],
): Promise<number> {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: output,
    useStyles: true,
  });
  let rowCount = 0;
  for (const { name, headers, load } of sheets) {
    // Reject before writing: a row past the remaining cap means too many.
    if ((await load(1, ROW_LIMIT - rowCount)).length > 0)
      throw new ApiException(422, 'REPORT_TOO_LARGE', {
        message: 'Too many rows. Narrow the date range.',
      });
    const sheet = workbook.addWorksheet(name);
    sheet.columns = headers.map((header) => ({
      width: Math.max(15, Math.min(header.length + 4, 35)),
    }));
    for (const row of [[name], ...filterRows, []]) sheet.addRow(row).commit();
    const header = sheet.addRow(headers);
    header.font = { bold: true };
    header.commit();
    for (let skip = 0; ; skip += EXPORT_BATCH_SIZE) {
      const rows = await load(EXPORT_BATCH_SIZE, skip);
      rowCount += rows.length;
      for (const row of rows) sheet.addRow(row.map(capCellText)).commit();
      if (rows.length < EXPORT_BATCH_SIZE) break;
    }
    sheet.commit();
  }
  await workbook.commit();
  return rowCount;
}

@Injectable()
export class ReportsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly compliance: VehicleComplianceRegistry,
    private readonly audit: AuditService,
    private readonly logger: PinoLogger,
  ) {}

  private async withReport<T>(
    type: ReportType,
    filters: ReportFilters,
    showPersonal: boolean,
    load: (
      sheets: ReportSheet[],
      vehicle: { plateNumber: string } | null,
    ) => Promise<T>,
  ) {
    if (type === 'vehicle-summary' && !filters.vehicleId)
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message: 'Select a vehicle for the vehicle summary.',
        details: [{ field: 'vehicleId', message: 'A vehicle is required.' }],
      });

    return this.prisma.$transaction(
      async (tx) => {
        const vehicle = filters.vehicleId
          ? await tx.vehicle.findUnique({
              where: { id: filters.vehicleId },
              select: { plateNumber: true },
            })
          : null;
        if (filters.vehicleId && !vehicle)
          throw new NotFoundException('Vehicle not found.');
        return load(
          reportSheets(tx, this.compliance, type, filters, showPersonal),
          vehicle,
        );
      },
      { isolationLevel: 'RepeatableRead', timeout: 30_000 },
    );
  }

  preview(type: ReportType, filters: ReportFilters, showPersonal: boolean) {
    return this.withReport(
      type,
      filters,
      showPersonal,
      async (sheets, vehicle) => {
        const sample = [];
        for (const { name, headers, load } of sheets) {
          const rows = await load(PREVIEW_LIMIT + 1);
          sample.push({
            name,
            headers,
            rows: rows
              .slice(0, PREVIEW_LIMIT)
              .map((row) =>
                row.map((cell) =>
                  cell === '' ? null : (capCellText(cell) ?? null),
                ),
              ),
            hasMore: rows.length > PREVIEW_LIMIT,
          });
        }
        return {
          filters: {
            from: filters.from ?? null,
            to: filters.to ?? null,
            vehicleId: filters.vehicleId ?? null,
            plateNumber: vehicle?.plateNumber ?? null,
          },
          sheets: sample,
        };
      },
    );
  }

  async download(
    type: ReportType,
    filters: ReportFilters,
    actorId: string,
    showPersonal: boolean,
  ) {
    // Finish encoding before sending headers so workbook and audit failures
    // can still return the standard API error response.
    const directory = await mkdtemp(join(tmpdir(), 'ignition-report-'));
    const fileName = type + '.xlsx';
    const path = join(directory, fileName);
    const output = createWriteStream(path);
    const warnCleanupFailed = (error: unknown) => {
      this.logger.warn({
        event: 'report.cleanup_failed',
        error: error instanceof Error ? error.name : 'Error',
      });
    };
    const cleanup = async () => {
      if (!output.closed) {
        // Not events.once: a late ExcelJS write fails after destroy, and that
        // 'error' must not replace the export's own error (#301).
        const closed = new Promise<void>((resolve) => {
          output.once('close', () => {
            resolve();
          });
        });
        output.on('error', warnCleanupFailed);
        output.destroy();
        await closed;
      }
      try {
        await rm(path, { force: true });
        await rmdir(directory);
      } catch (error) {
        warnCleanupFailed(error);
      }
    };
    try {
      const rowCount = await this.withReport(
        type,
        filters,
        showPersonal,
        (sheets, vehicle) =>
          writeWorkbook(output, sheets, [
            ['From', filters.from ?? 'All dates'],
            ['To', filters.to ?? 'All dates'],
            ['Vehicle', vehicle?.plateNumber ?? 'All vehicles'],
          ]),
      );
      const exportId = randomUUID();
      await this.audit.record(this.prisma, {
        action: 'report.exported',
        entityType: 'Report',
        entityId: exportId,
        actorId,
        metadata: { reportType: type, filters, rowCount },
      });
      this.logger.info({
        event: 'report.exported',
        exportId,
        actorId,
        reportType: type,
        ...filters,
        rowCount,
      });
      const handle = await open(path, 'r');
      const stream = handle.createReadStream();
      stream.once('close', () => void cleanup());
      return new StreamableFile(stream, {
        type: XLSX,
        disposition: `attachment; filename="${fileName}"`,
      });
    } catch (error) {
      await cleanup();
      throw error;
    }
  }
}
