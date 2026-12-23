import { createHash } from 'node:crypto';
import sharp from 'sharp';

export interface LegacyRow {
  plate: string;
  driverName: string;
  washDate: string;
  location: string;
  notes: string;
  photo: string | null;
  createdAt: string;
}

export interface PlannedWash extends LegacyRow {
  note: string;
}

const COLUMNS = {
  plate: 'Plate Number',
  driver: 'Driver',
  washDate: 'Wash Date',
  location: 'Location',
  notes: 'Notes',
  photo: 'Picture with GPS',
  createdAt: 'Created At',
} as const;
const NOTES_DRIVER = /^Driver:\s*(.+)$/i;
export const LEGACY_PREFIX = '[Legacy import]';
export const NO_PHOTO_PREFIX = '[Legacy import: no photo in legacy system]';

function decodeCell(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
}

function cellsOf(row: string): string[] {
  return [...row.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(([, cell]) =>
    decodeCell(cell),
  );
}

/** Reads the legacy system's "Car Wash Report" export, an HTML table saved as .xls. */
export function parseLegacyExport(html: string): LegacyRow[] {
  const rows = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) =>
    cellsOf(row),
  );
  const headerIndex = rows.findIndex((cells) => cells.includes(COLUMNS.plate));
  const header = headerIndex < 0 ? undefined : rows[headerIndex];
  if (!header) throw new Error('The export has no car wash header row.');
  const column = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`The export has no "${name}" column.`);
    return index;
  };
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, name]) => [key, column(name)]),
  ) as Record<keyof typeof COLUMNS, number>;

  return rows.slice(headerIndex + 1).map((cells) => {
    const notes = cells[at.notes] ?? '';
    const driver = cells[at.driver] ?? '';
    return {
      plate: cells[at.plate] ?? '',
      // Early legacy rows left Driver empty and named the driver in the notes.
      driverName: driver || (NOTES_DRIVER.exec(notes)?.[1]?.trim() ?? ''),
      washDate: cells[at.washDate] ?? '',
      location: cells[at.location] ?? '',
      notes,
      photo: cells[at.photo] || null,
      createdAt: cells[at.createdAt] ?? '',
    };
  });
}

/**
 * Drops legacy double-submits (same vehicle, day, driver, and photo bytes) and
 * prefixes each note so imported washes are recognizable.
 */
export function planWashes(
  rows: readonly LegacyRow[],
  photoDigest: (photo: string) => string,
): { washes: PlannedWash[]; duplicates: LegacyRow[] } {
  const seen = new Set<string>();
  const washes: PlannedWash[] = [];
  const duplicates: LegacyRow[] = [];
  const ordered = [...rows].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  for (const row of ordered) {
    const digest = row.photo
      ? photoDigest(row.photo)
      : `no-photo:${row.createdAt}`;
    const key = [
      row.plate,
      row.washDate,
      row.driverName.toUpperCase(),
      digest,
    ].join('|');
    if (seen.has(key)) {
      duplicates.push(row);
      continue;
    }
    seen.add(key);
    const prefix = row.photo ? LEGACY_PREFIX : NO_PHOTO_PREFIX;
    washes.push({
      ...row,
      note: [prefix, row.notes].filter(Boolean).join(' '),
    });
  }
  return { washes, duplicates };
}

const MAX_INPUT_PIXELS = 40_000_000;

/**
 * Runs the server's thumbnail step on a photo. Some legacy uploads were cut
 * short: they fail that strict decode but still decode leniently in full, so
 * those JPEGs are re-encoded (EXIF kept) instead of being rejected.
 */
export async function preparePhoto(
  data: Buffer,
  isJpeg: boolean,
): Promise<{ data: Buffer; isRepaired: boolean }> {
  const isDecodable = await sharp(data, { limitInputPixels: MAX_INPUT_PIXELS })
    .autoOrient()
    .resize({
      width: 320,
      height: 320,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg()
    .toBuffer()
    .then(
      () => true,
      () => false,
    );
  if (isDecodable) return { data, isRepaired: false };
  if (!isJpeg) throw new Error('the image cannot be decoded');
  const repaired = await sharp(data, {
    failOn: 'none',
    limitInputPixels: MAX_INPUT_PIXELS,
  })
    .keepMetadata()
    .jpeg({ quality: 90 })
    .toBuffer();
  return { data: repaired, isRepaired: true };
}

export function sha256(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Stands in for the photo Ignition requires when the legacy row had none. */
export function renderNoPhotoPlaceholder(
  plate: string,
  washDate: string,
): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
  <rect width="100%" height="100%" fill="#e5e7eb"/>
  <text x="400" y="270" font-family="sans-serif" font-size="44" text-anchor="middle" fill="#374151">No photo – legacy record</text>
  <text x="400" y="340" font-family="sans-serif" font-size="30" text-anchor="middle" fill="#6b7280">${plate} · ${washDate}</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
