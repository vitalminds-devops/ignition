import { randomUUID } from 'node:crypto';
import { mkdtemp, open, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import type { ReportFilters } from './report-sheets.js';

const ROW_LIMIT = 50_000;
const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

@Injectable()
export class ReportsService {
  constructor(
    @Inject(PrismaClient) private readonly prisma: PrismaClient,
    private readonly compliance: VehicleComplianceRegistry,
    private readonly audit: AuditService,
    private readonly logger: PinoLogger,
  ) {}

  async download(
    type: ReportType,
    filters: ReportFilters,
    actorId: string,
    showPersonal: boolean,
  ) {
    if (type === 'vehicle-summary' && !filters.vehicleId)
      throw new ApiException(400, 'VALIDATION_FAILED', {
        message: 'Select a vehicle for the vehicle summary.',
        details: [{ field: 'vehicleId', message: 'A vehicle is required.' }],
      });

    const { vehicle, data, rowCount } = await this.prisma.$transaction(
      async (tx) => {
        const vehicle = filters.vehicleId
          ? await tx.vehicle.findUnique({
              where: { id: filters.vehicleId },
              select: { plateNumber: true },
            })
          : null;
        if (filters.vehicleId && !vehicle)
          throw new NotFoundException('Vehicle not found.');
        const sheets = reportSheets(
          tx,
          this.compliance,
          type,
          filters,
          showPersonal,
        );
        const data = [];
        let rowCount = 0;
        for (const sheet of sheets) {
          const rows = await sheet.load(ROW_LIMIT - rowCount + 1);
          rowCount += rows.length;
          if (rowCount > ROW_LIMIT)
            throw new ApiException(422, 'REPORT_TOO_LARGE', {
              message: 'Too many rows. Narrow the date range.',
            });
          data.push({ name: sheet.name, headers: sheet.headers, rows });
        }
        return { vehicle, data, rowCount };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30_000 },
    );

    // Finish encoding before sending headers so workbook and audit failures
    // can still return the standard API error response.
    const directory = await mkdtemp(join(tmpdir(), 'vms-report-'));
    const fileName = type + '.xlsx';
    const path = join(directory, fileName);
    const cleanup = async () => {
      try {
        await rm(path, { force: true });
        await rmdir(directory);
      } catch (error) {
        this.logger.warn({
          event: 'report.cleanup_failed',
          error: error instanceof Error ? error.name : 'Error',
        });
      }
    };
    try {
      const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
        filename: path,
        useStyles: true,
      });
      for (const { name, headers, rows } of data) {
        const sheet = workbook.addWorksheet(name);
        sheet.columns = headers.map((header) => ({
          width: Math.max(15, Math.min(header.length + 4, 35)),
        }));
        sheet.addRow([name]).commit();
        sheet.addRow(['From', filters.from ?? 'All dates']).commit();
        sheet.addRow(['To', filters.to ?? 'All dates']).commit();
        sheet
          .addRow(['Vehicle', vehicle?.plateNumber ?? 'All vehicles'])
          .commit();
        sheet.addRow([]).commit();
        const header = sheet.addRow(headers);
        header.font = { bold: true };
        header.commit();
        for (const row of rows) {
          sheet
            .addRow(
              row.map((cell) =>
                typeof cell === 'string' ? cell.slice(0, 32_767) : cell,
              ),
            )
            .commit();
        }
        sheet.commit();
      }
      await workbook.commit();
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
