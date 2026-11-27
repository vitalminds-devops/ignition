import { ApiError, getBrowserApi } from '@/lib/api-client';

export type FileCategory =
  | 'LICENSE_IMAGE'
  | 'COMPLIANCE_DOCUMENT'
  | 'JOB_ORDER_RECEIPT'
  | 'ODOMETER_PHOTO'
  | 'CAR_WASH_PHOTO';

const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const PHOTO_TYPES = ['image/jpeg', 'image/png'];
const UPLOAD_TYPES: Record<FileCategory, string[]> = {
  LICENSE_IMAGE: DOCUMENT_TYPES,
  COMPLIANCE_DOCUMENT: DOCUMENT_TYPES,
  JOB_ORDER_RECEIPT: DOCUMENT_TYPES,
  ODOMETER_PHOTO: [...PHOTO_TYPES, 'image/webp'],
  CAR_WASH_PHOTO: PHOTO_TYPES,
};
const EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/pdf': ['pdf'],
};
const MIB = 1024 ** 2;
const MAX_IMAGE_EDGE = 1600;

export function allowedUploadTypes(category: FileCategory): string {
  return UPLOAD_TYPES[category].join(',');
}

export async function resizeToJpeg(file: File): Promise<File> {
  if (file.type === 'application/pdf') return file;
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new ApiError(422, {
      code: 'FILE_TYPE_NOT_ALLOWED',
      message: 'This image could not be read.',
    });
  }
  try {
    const scale = Math.min(
      1,
      MAX_IMAGE_EDGE / Math.max(image.width, image.height),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Image resizing is unavailable.');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<File>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('The image could not be resized.'));
            return;
          }
          resolve(
            new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
              type: 'image/jpeg',
            }),
          );
        },
        'image/jpeg',
        0.78,
      );
    });
  } finally {
    image.close();
  }
}

export async function uploadFile(
  file: File,
  options: {
    category: FileCategory;
    csrfToken: string;
    signal: AbortSignal;
    onProgress: (loaded: number, total: number) => void;
  },
): Promise<string> {
  const { category, csrfToken, signal, onProgress } = options;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (
    !UPLOAD_TYPES[category].includes(file.type) ||
    !EXTENSIONS[file.type]?.includes(extension)
  )
    throw new ApiError(422, {
      code: 'FILE_TYPE_NOT_ALLOWED',
      message: 'Choose a supported file type.',
    });
  const limit = category === 'ODOMETER_PHOTO' ? 10 : 5;
  if (file.size > limit * MIB)
    throw new ApiError(422, {
      code: 'FILE_TOO_LARGE',
      message: `Choose a file up to ${limit} MB.`,
    });
  const resized = await resizeToJpeg(file);
  if (resized.size > limit * MIB)
    throw new ApiError(422, {
      code: 'FILE_TOO_LARGE',
      message: `Choose a file up to ${limit} MB.`,
    });
  const body = new FormData();
  body.set('file', resized);
  body.set('category', category);
  const { id } = await getBrowserApi().upload<{ id: string }>('/files', {
    body,
    csrfToken,
    signal,
    onProgress,
  });
  return id;
}
