import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  normalizeName,
  parseLegacyExport,
  planWashes,
  preparePhoto,
  renderNoPhotoPlaceholder,
  type LegacyRow,
} from '../../scripts/legacy-car-washes.js';

const HEADER =
  '<tr><th colspan="11">Car Wash Report</th></tr><tr><th>Plate Number</th><th>Brand</th><th>Model</th><th>Driver</th><th>Wash Date</th><th>Location</th><th>Notes</th><th>Picture with GPS</th><th>Created By</th><th>Created At</th><th>Updated By</th></tr>';

function exportOf(...rows: string[][]): string {
  const body = rows
    .map(
      (cells) =>
        `<tr>${cells.map((cell) => `<td style="x">${cell}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<html><body><table>${HEADER}${body}</table></body></html>`;
}

function row(overrides: Partial<LegacyRow> = {}): LegacyRow {
  return {
    plate: 'ABC1234',
    driverName: 'JUAN DELA CRUZ',
    washDate: '2026-05-01',
    location: 'Calapan',
    notes: '',
    photo: 'CW-1.jpg',
    createdAt: '2026-05-01 08:00:00',
    ...overrides,
  };
}

describe('parseLegacyExport', () => {
  it('reads each data row by its column header and decodes entities', () => {
    const rows = parseLegacyExport(
      exportOf([
        'ABC1234',
        'TOYOTA',
        'X',
        'JUAN DELA CRUZ',
        '2026-05-01',
        'Sta. Rosa &amp; Baco',
        'Done',
        'CW-1.jpg',
        '',
        '2026-05-01 08:00:00',
        '',
      ]),
    );

    expect(rows).toEqual([
      row({ location: 'Sta. Rosa & Baco', notes: 'Done' }),
    ]);
  });

  it('takes the driver from the notes when the Driver column is empty', () => {
    const [parsed] = parseLegacyExport(
      exportOf([
        'ABC1234',
        'B',
        'M',
        '',
        '2025-12-01',
        'Calapan',
        'Driver: Pedro Santos',
        '',
        '',
        '2025-12-09 16:56:57',
        '',
      ]),
    );

    expect(parsed).toMatchObject({ driverName: 'Pedro Santos', photo: null });
  });

  it('rejects an export without the car wash columns', () => {
    expect(() =>
      parseLegacyExport('<table><tr><td>x</td></tr></table>'),
    ).toThrow('no car wash header row');
  });
});

describe('planWashes', () => {
  const digest = (photo: string): string =>
    photo === 'CW-3.jpg' ? 'other' : 'same';

  it('keeps only the first of a double-submit with identical photo bytes', () => {
    const first = row({ photo: 'CW-1.jpg', createdAt: '2026-05-01 08:00:00' });
    const again = row({ photo: 'CW-2.jpg', createdAt: '2026-05-01 08:00:01' });

    const { washes, duplicates } = planWashes([again, first], digest);

    expect(washes.map(({ photo }) => photo)).toEqual(['CW-1.jpg']);
    expect(duplicates).toEqual([again]);
  });

  it('keeps washes on different days even when the photo is reused', () => {
    const { washes } = planWashes(
      [
        row({ washDate: '2026-12-05' }),
        row({ washDate: '2026-12-14', photo: 'CW-2.jpg' }),
      ],
      digest,
    );

    expect(washes).toHaveLength(2);
  });

  it('keeps same-day washes with different photos', () => {
    const { washes } = planWashes([row(), row({ photo: 'CW-3.jpg' })], digest);

    expect(washes).toHaveLength(2);
  });

  it('marks every note as a legacy import and flags a missing photo', () => {
    const { washes } = planWashes(
      [
        row({ notes: 'Done' }),
        row({
          photo: null,
          notes: 'Driver: Pedro Santos',
          washDate: '2025-12-01',
          createdAt: '2025-12-09 16:56:57',
        }),
      ],
      digest,
    );

    expect(washes.map(({ note }) => note)).toEqual([
      '[Legacy import: no photo in legacy system] Driver: Pedro Santos',
      '[Legacy import] Done',
    ]);
  });
});

describe('normalizeName', () => {
  it('ignores case, punctuation, and extra spaces', () => {
    expect(normalizeName(' Juan  dela-Cruz ')).toBe('JUAN DELA CRUZ');
  });

  it('keeps letters such as Ñ', () => {
    expect(normalizeName('Quiñones')).toBe('QUIÑONES');
  });
});

describe('renderNoPhotoPlaceholder', () => {
  it('renders a PNG image', async () => {
    const image = await renderNoPhotoPlaceholder('ABC1234', '2025-12-01');

    expect(await sharp(image).metadata()).toMatchObject({
      format: 'png',
      width: 800,
    });
  });
});

describe('preparePhoto', () => {
  async function jpeg(): Promise<Buffer> {
    return sharp({
      create: {
        width: 256,
        height: 256,
        channels: 3,
        background: '#888',
        noise: { type: 'gaussian', mean: 128, sigma: 30 },
      },
    })
      .jpeg()
      .toBuffer();
  }

  it('passes an intact photo through unchanged', async () => {
    const data = await jpeg();

    expect(await preparePhoto(data, true)).toEqual({ data, isRepaired: false });
  });

  it('re-encodes a truncated JPEG into one the server accepts', async () => {
    const data = await jpeg();
    const truncated = data.subarray(0, data.length - 500);

    const photo = await preparePhoto(truncated, true);

    expect(photo.isRepaired).toBe(true);
    expect(await preparePhoto(photo.data, true)).toMatchObject({
      isRepaired: false,
    });
  });

  it('rejects an undecodable PNG', async () => {
    await expect(
      preparePhoto(Buffer.from('not an image'), false),
    ).rejects.toThrow('cannot be decoded');
  });
});
