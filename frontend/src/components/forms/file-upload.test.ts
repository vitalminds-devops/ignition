// @vitest-environment jsdom

import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { resizeToJpeg, uploadFile } from './file-upload';

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('scales the long edge to 1600 pixels and emits JPEG', async () => {
  const close = vi.fn();
  const bitmap = { width: 3200, height: 2400, close };
  const drawImage = vi.fn();
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage,
    fillStyle: '',
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (callback, type) => {
      callback(new Blob(['jpeg fixture'], { type }));
    },
  );
  const resized = await resizeToJpeg(
    new File(['photo'], 'trip.png', { type: 'image/png' }),
  );
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 1200);
  expect(resized.name).toBe('trip.jpg');
  expect(resized.type).toBe('image/jpeg');
  expect(close).toHaveBeenCalledOnce();
});

it('keeps a detailed odometer photo within the mobile upload budget', async () => {
  const upload = vi.fn().mockResolvedValue({ id: 'photo-id' });
  vi.mocked(getBrowserApi).mockReturnValue({ upload } as unknown as ReturnType<
    typeof getBrowserApi
  >);
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn().mockResolvedValue({
      width: 3200,
      height: 2400,
      close: vi.fn(),
    }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  const attempts: { width: number; quality?: number }[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback,
    type,
    quality,
  ) {
    attempts.push({ width: this.width, quality });
    const bytes = this.width === 1600 ? 410_000 : 380_000;
    callback(new Blob([new Uint8Array(bytes)], { type }));
  });
  await uploadFile(new File(['photo'], 'trip.jpg', { type: 'image/jpeg' }), {
    category: 'ODOMETER_PHOTO',
    csrfToken: 'test-only',
    signal: new AbortController().signal,
    onProgress: vi.fn(),
  });
  const body: FormData = upload.mock.calls[0][1].body;
  expect((body.get('file') as File).size).toBeLessThanOrEqual(400_000);
  expect(attempts).toEqual([
    { width: 1600, quality: 0.78 },
    { width: 1600, quality: 0.6 },
    { width: 1280, quality: 0.6 },
  ]);
});

it('sends a PDF intact with its category and returns the file ID', async () => {
  const upload = vi.fn().mockResolvedValue({ id: 'file-id' });
  vi.mocked(getBrowserApi).mockReturnValue({ upload } as unknown as ReturnType<
    typeof getBrowserApi
  >);
  const file = new File(['fixture'], 'receipt.pdf', {
    type: 'application/pdf',
  });
  const signal = new AbortController().signal;
  const onProgress = vi.fn();
  await expect(
    uploadFile(file, {
      category: 'JOB_ORDER_RECEIPT',
      csrfToken: 'test-only',
      signal,
      onProgress,
    }),
  ).resolves.toBe('file-id');
  expect(upload).toHaveBeenCalledWith(
    '/files',
    expect.objectContaining({ csrfToken: 'test-only', signal, onProgress }),
  );
  const body: FormData = upload.mock.calls[0][1].body;
  expect(body.get('category')).toBe('JOB_ORDER_RECEIPT');
  expect(body.get('file')).toBe(file);
});
