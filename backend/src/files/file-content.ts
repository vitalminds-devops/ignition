import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import { ApiException } from '#src/common/api-error.js';
import type { FileCategory } from '#src/generated/prisma/client.js';

const MIB = 1024 * 1024;
export const MAX_UPLOAD_BYTES = 10 * MIB;
const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const IMAGE_EXTENSIONS: Partial<Record<string, readonly string[]>> = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

export function fileTooLarge() {
  return new ApiException(422, 'FILE_TOO_LARGE', {
    message: 'This file exceeds the size limit for its category.',
  });
}

function typeNotAllowed() {
  return new ApiException(422, 'FILE_TYPE_NOT_ALLOWED', {
    message: 'Choose a supported file for this category.',
  });
}

export async function inspectUpload(
  category: FileCategory,
  name: string,
  buffer: Buffer,
) {
  if (
    buffer.length > (category === 'ODOMETER_PHOTO' ? MAX_UPLOAD_BYTES : 5 * MIB)
  )
    throw fileTooLarge();
  const allowed =
    category === 'ODOMETER_PHOTO'
      ? ['image/jpeg', 'image/png', 'image/webp']
      : category === 'CAR_WASH_PHOTO'
        ? ['image/jpeg', 'image/png']
        : DOCUMENT_TYPES;

  const detected = await fileTypeFromBuffer(buffer).catch(() => undefined);
  const extension = extname(name).toLowerCase();
  if (
    !detected ||
    !allowed.includes(detected.mime) ||
    !IMAGE_EXTENSIONS[detected.mime]?.includes(extension)
  )
    throw typeNotAllowed();

  const thumbnail = detected.mime.startsWith('image/')
    ? await sharp(buffer, { limitInputPixels: 40_000_000 })
        .autoOrient()
        .resize({
          width: 320,
          height: 320,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 80 })
        .toBuffer()
        .catch(() => {
          throw typeNotAllowed();
        })
    : null;
  return { mimeType: detected.mime, thumbnail };
}
