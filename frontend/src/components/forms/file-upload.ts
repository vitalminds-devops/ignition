import { ApiError, getBrowserApi } from '@/lib/api-client';
import type { ComplianceType } from '@/features/compliance/api';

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
const CAMERA_PHOTO_BUDGET = 400_000;

export function allowedUploadTypes(category: FileCategory): string {
  return UPLOAD_TYPES[category].join(',');
}

function uploadLimitMb(category: FileCategory): number {
  return category === 'ODOMETER_PHOTO' ? 10 : 5;
}

/** What a category accepts, e.g. "PDF, JPG, or PNG, up to 5 MB." */
export function describeUploadRule(category: FileCategory): string {
  const names = UPLOAD_TYPES[category].map((type) =>
    EXTENSIONS[type][0].toUpperCase(),
  );
  const list =
    names.length > 2
      ? names.slice(0, -1).join(', ') + ', or ' + names.at(-1)
      : names.join(' or ');
  return `${list}, up to ${uploadLimitMb(category)} MB.`;
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The image could not be resized.'));
      },
      'image/jpeg',
      quality,
    );
  });
}

export async function resizeToJpeg(
  file: File,
  maxBytes = Infinity,
): Promise<File> {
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
    let scale = Math.min(
      1,
      MAX_IMAGE_EDGE / Math.max(image.width, image.height),
    );
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Image resizing is unavailable.');
    const draw = () => {
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    draw();
    let jpeg = await encodeJpeg(canvas, 0.78);
    if (jpeg.size > maxBytes) jpeg = await encodeJpeg(canvas, 0.6);
    while (jpeg.size > maxBytes) {
      if (Math.max(canvas.width, canvas.height) === 1)
        throw new Error('The image could not be resized.');
      scale *= 0.8;
      draw();
      jpeg = await encodeJpeg(canvas, 0.6);
    }
    return new File([jpeg], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
      type: 'image/jpeg',
    });
  } finally {
    image.close();
  }
}

export async function uploadFile(
  file: File,
  options: {
    category: FileCategory;
    complianceType?: ComplianceType;
    csrfToken: string;
    signal: AbortSignal;
    onProgress: (loaded: number, total: number) => void;
    /** Gets the checked, resized file before it's sent, so it can be kept offline. */
    onPrepared?: (file: File) => void;
  },
): Promise<string> {
  const { category, complianceType, csrfToken, signal, onProgress } = options;
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (
    !UPLOAD_TYPES[category].includes(file.type) ||
    !EXTENSIONS[file.type]?.includes(extension)
  )
    throw new ApiError(422, {
      code: 'FILE_TYPE_NOT_ALLOWED',
      message: 'Choose a supported file type.',
    });
  const limit = uploadLimitMb(category);
  if (file.size > limit * MIB)
    throw new ApiError(422, {
      code: 'FILE_TOO_LARGE',
      message: `Choose a file up to ${limit} MB.`,
    });
  const cameraPhoto =
    category === 'ODOMETER_PHOTO' || category === 'CAR_WASH_PHOTO';
  const resized = await resizeToJpeg(
    file,
    cameraPhoto ? CAMERA_PHOTO_BUDGET : undefined,
  );
  if (resized.size > limit * MIB)
    throw new ApiError(422, {
      code: 'FILE_TOO_LARGE',
      message: `Choose a file up to ${limit} MB.`,
    });
  options.onPrepared?.(resized);
  const body = new FormData();
  body.set('file', resized);
  body.set('category', category);
  if (complianceType) body.set('complianceType', complianceType);
  const { id } = await getBrowserApi().upload<{ id: string }>('/files', {
    body,
    csrfToken,
    signal,
    onProgress,
  });
  return id;
}
