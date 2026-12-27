import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { z } from 'zod';
import { EARLIEST_WORK_DAY } from '#src/common/field-error.js';
import {
  normalizeName,
  parseLegacyExport,
  planWashes,
  preparePhoto,
  renderNoPhotoPlaceholder,
  sha256,
  type PlannedWash,
} from './legacy-car-washes.js';

// Mirrors inspectUpload's CAR_WASH_PHOTO rules so the dry run catches rejects.
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_EXTENSIONS: Partial<Record<string, readonly string[]>> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};
const REQUEST_TIMEOUT_MS = 60_000;
const PAGE_SIZE = '100';

const envSchema = z.object({
  IMPORT_API_URL: z.url(),
  IMPORT_USERNAME: z.string().min(1),
  IMPORT_PASSWORD: z.string().min(1),
  // The app origin the login guard expects; defaults to the API's own origin.
  IMPORT_ORIGIN: z.url().optional(),
});
const driverMapSchema = z.record(z.string(), z.string());
const idSchema = z.object({ data: z.object({ id: z.uuid() }) });
const meSchema = z.object({ data: z.object({ csrfToken: z.string() }) });
const vehiclesSchema = z.object({
  data: z.array(z.object({ id: z.uuid(), plateNumber: z.string() })),
});
const driversSchema = z.object({
  data: z.array(
    z.object({
      id: z.uuid(),
      firstName: z.string(),
      middleName: z.string().nullable().optional(),
      lastName: z.string(),
    }),
  ),
});
const washesSchema = z.object({
  data: z.array(z.object({ driver: z.object({ id: z.uuid() }) })),
});

interface Target {
  wash: PlannedWash;
  vehicleId?: string;
  plateNumber?: string;
  driverId?: string;
  problems: string[];
  exists: boolean;
  isRepaired?: boolean;
}

class Api {
  private cookie = '';
  private csrf = '';

  constructor(
    private readonly baseUrl: string,
    private readonly origin: string,
  ) {}

  async login(username: string, password: string): Promise<void> {
    const response = await this.send('POST', '/auth/login', {
      body: JSON.stringify({ username, password }),
      headers: { 'Content-Type': 'application/json', Origin: this.origin },
    });
    this.cookie = response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(';')[0])
      .join('; ');
    const me = meSchema.parse(
      await (await this.send('GET', '/auth/me')).json(),
    );
    this.csrf = me.data.csrfToken;
  }

  async get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    return schema.parse(await (await this.send('GET', path)).json());
  }

  async post(path: string, body: FormData | object): Promise<string> {
    const isForm = body instanceof FormData;
    const response = await this.send('POST', path, {
      body: isForm ? body : JSON.stringify(body),
      headers: isForm ? {} : { 'Content-Type': 'application/json' },
    });
    return idSchema.parse(await response.json()).data.id;
  }

  private async send(
    method: string,
    path: string,
    init: { body?: BodyInit; headers?: Record<string, string> } = {},
  ): Promise<Response> {
    const response = await fetch(this.baseUrl + path, {
      method,
      body: init.body,
      headers: {
        ...init.headers,
        ...(this.cookie && { Cookie: this.cookie }),
        ...(this.csrf && { 'X-CSRF-Token': this.csrf }),
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok)
      throw new Error(
        `${method} ${path.split('?')[0]} failed with ${String(response.status)}: ${await response.text()}`,
      );
    return response;
  }
}

async function loadPhoto(
  path: string,
  name: string,
): Promise<{ data: Buffer; isRepaired: boolean }> {
  const original = await readFile(path).catch(() => undefined);
  if (!original) throw new Error(`photo ${name} is missing`);
  const type = await fileTypeFromBuffer(original);
  if (
    !type ||
    !PHOTO_EXTENSIONS[type.mime]?.includes(extname(name).toLowerCase())
  )
    throw new Error(
      `photo ${name} is not a JPEG or PNG matching its extension`,
    );
  const photo = await preparePhoto(original, type.mime === 'image/jpeg').catch(
    (error: unknown) => {
      throw new Error(`photo ${name}: ${(error as Error).message}`);
    },
  );
  if (photo.data.length > MAX_PHOTO_BYTES)
    throw new Error(`photo ${name} is over 5 MiB`);
  return photo;
}

async function resolveVehicle(api: Api, plate: string) {
  const { data } = await api.get(
    `/car-washes/vehicle-options?q=${encodeURIComponent(plate)}&pageSize=${PAGE_SIZE}`,
    vehiclesSchema,
  );
  const key = plate.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  return data.find(
    (vehicle) =>
      vehicle.plateNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase() === key,
  );
}

async function resolveDriver(api: Api, name: string): Promise<string[]> {
  const wanted = normalizeName(name);
  const lastWord = wanted.split(' ').at(-1) ?? wanted;
  const { data } = await api.get(
    `/drivers?q=${encodeURIComponent(lastWord)}&pageSize=${PAGE_SIZE}`,
    driversSchema,
  );
  return data
    .filter(({ firstName, middleName, lastName }) =>
      [
        `${firstName} ${lastName}`,
        `${firstName} ${middleName ?? ''} ${lastName}`,
      ]
        .map(normalizeName)
        .includes(wanted),
    )
    .map(({ id }) => id);
}

async function resolveTarget(
  api: Api,
  wash: PlannedWash,
  context: { photos: string; driverMap: Record<string, string>; today: string },
): Promise<Target> {
  const target: Target = { wash, problems: [], exists: false };
  if (wash.photo) {
    await loadPhoto(join(context.photos, wash.photo), wash.photo).then(
      ({ isRepaired }) => {
        target.isRepaired = isRepaired;
      },
      (error: unknown) => {
        target.problems.push((error as Error).message);
      },
    );
  }
  if (wash.location.length === 0 || wash.location.length > 100)
    target.problems.push('location must be 1–100 characters');
  if (wash.washDate > context.today)
    target.problems.push('wash date is in the future');
  if (wash.washDate < EARLIEST_WORK_DAY)
    target.problems.push('wash date is before 2000 (BR-43)');

  const vehicle = await resolveVehicle(api, wash.plate);
  if (vehicle)
    Object.assign(target, {
      vehicleId: vehicle.id,
      plateNumber: vehicle.plateNumber,
    });
  else target.problems.push(`no in-service company vehicle ${wash.plate}`);

  const name = context.driverMap[wash.driverName] ?? wash.driverName;
  const drivers = name ? await resolveDriver(api, name) : [];
  if (drivers.length === 1) target.driverId = drivers[0];
  else
    target.problems.push(
      `driver "${wash.driverName}" matches ${String(drivers.length)} Ignition drivers; add it to driver-map.json`,
    );

  if (target.vehicleId && target.driverId) {
    const { data } = await api.get(
      `/car-washes?vehicleId=${target.vehicleId}&from=${wash.washDate}&to=${wash.washDate}&pageSize=${PAGE_SIZE}`,
      washesSchema,
    );
    target.exists = data.some(({ driver }) => driver.id === target.driverId);
  }
  return target;
}

async function importWash(
  api: Api,
  target: Target,
  photos: string,
): Promise<void> {
  const { wash, plateNumber = wash.plate } = target;
  const [data, name] = wash.photo
    ? [(await loadPhoto(join(photos, wash.photo), wash.photo)).data, wash.photo]
    : [
        await renderNoPhotoPlaceholder(plateNumber, wash.washDate),
        `legacy-no-photo-${wash.washDate}.png`,
      ];
  const type = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
  const form = new FormData();
  form.append('category', 'CAR_WASH_PHOTO');
  form.append('file', new Blob([new Uint8Array(data)], { type }), name);
  const photoFileId = await api.post('/files', form);
  await api.post('/car-washes', {
    vehicleId: target.vehicleId,
    driverId: target.driverId,
    washDate: wash.washDate,
    location: wash.location,
    notes: wash.note,
    photoFileId,
  });
}

async function readWorkspace(directory: string) {
  const exportName = (await readdir(directory)).find((name) =>
    name.endsWith('.xls'),
  );
  if (!exportName) throw new Error(`No .xls export in ${directory}.`);
  const rows = parseLegacyExport(
    await readFile(join(directory, exportName), 'utf8'),
  );
  const driverMap = driverMapSchema.parse(
    JSON.parse(
      await readFile(join(directory, 'driver-map.json'), 'utf8').catch(
        () => '{}',
      ),
    ) as unknown,
  );
  const photos = join(directory, 'car_wash');
  const digests = new Map(
    await Promise.all(
      rows
        .flatMap(({ photo }) => (photo ? [photo] : []))
        .map(async (photo) => {
          const data = await readFile(join(photos, photo)).catch(() =>
            Buffer.from(photo),
          );
          return [photo, sha256(data)] as const;
        }),
    ),
  );
  return { rows, driverMap, photos, digests };
}

function formatTarget(target: Target): string {
  const { wash } = target;
  const photo = wash.photo ?? 'placeholder';
  const status = target.problems.length
    ? `BLOCKED: ${target.problems.join('; ')}`
    : target.exists
      ? 'EXISTS, skipped'
      : target.isRepaired
        ? 'ready (truncated photo repaired)'
        : 'ready';
  return `${wash.plate.padEnd(8)} ${wash.washDate}  ${photo.padEnd(26)} ${status}`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const shouldExecute = args.includes('--execute');
  const [directory] = args.filter((arg) => !arg.startsWith('--'));
  if (!directory)
    throw new Error(
      'Usage: pnpm run car-washes:import-legacy <workspace-directory> [--execute]',
    );
  const env = envSchema.safeParse(process.env);
  if (!env.success)
    throw new Error(
      `Invalid environment settings: ${env.error.issues.map(({ path }) => path.join('.')).join(', ')}`,
    );
  const baseUrl = env.data.IMPORT_API_URL.replace(/\/$/, '');

  const { rows, driverMap, photos, digests } = await readWorkspace(directory);
  const { washes, duplicates } = planWashes(
    rows,
    (photo) => digests.get(photo) ?? photo,
  );
  const api = new Api(
    baseUrl,
    env.data.IMPORT_ORIGIN ?? new URL(baseUrl).origin,
  );
  await api.login(env.data.IMPORT_USERNAME, env.data.IMPORT_PASSWORD);

  const today = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Manila',
  });
  const context = { photos, driverMap, today };
  // Sequential on purpose: a few dozen rows, and it keeps the API load gentle.
  const targets: Target[] = [];
  for (const wash of washes)
    targets.push(await resolveTarget(api, wash, context));
  for (const target of targets) console.log(formatTarget(target));

  const blocked = targets.filter(({ problems }) => problems.length);
  const pending = targets.filter(
    ({ problems, exists }) => !problems.length && !exists,
  );
  console.log(
    '\n%d legacy rows: %d double-submits dropped, %d washes (%d without a photo), %d already in Ignition, %d blocked, %d to import.',
    rows.length,
    duplicates.length,
    washes.length,
    washes.filter(({ photo }) => !photo).length,
    targets.filter(({ exists }) => exists).length,
    blocked.length,
    pending.length,
  );
  if (!shouldExecute) {
    console.log('Dry run: nothing was written.');
    return;
  }
  if (blocked.length)
    throw new Error('Resolve the blocked rows before --execute.');

  for (const [index, target] of pending.entries()) {
    await importWash(api, target, photos);
    console.log(
      'Imported %d/%d: %s',
      index + 1,
      pending.length,
      formatTarget(target),
    );
  }
  console.log('Done: %d washes imported.', pending.length);
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Car wash import failed.',
  );
  process.exitCode = 1;
}
