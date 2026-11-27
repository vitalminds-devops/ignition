'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { JSX } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { allowedUploadTypes, uploadFile } from './file-upload';
import type { FileCategory } from './file-upload';

interface FileUploadFieldProps {
  category: FileCategory;
  label: string;
  csrfToken: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
  error?: string;
}

type UploadState =
  | { status: 'idle' }
  | { status: 'uploading'; progress?: number }
  | { status: 'failed'; file: File; message: string; retryable: boolean }
  | { status: 'saved'; id: string; name: string };

export function FileUploadField(props: FileUploadFieldProps): JSX.Element {
  return <UploadField {...props} />;
}

export function CameraField(props: FileUploadFieldProps): JSX.Element {
  return <UploadField {...props} camera />;
}

function UploadField({
  category,
  label,
  csrfToken,
  value,
  onChange,
  onPendingChange,
  disabled,
  error,
  camera,
}: FileUploadFieldProps & { camera?: boolean }): JSX.Element {
  const id = useId();
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<UploadState>({ status: 'idle' });
  const failure = state.status === 'failed' ? state : undefined;
  const message = error ?? failure?.message;
  useEffect(() => () => request.current?.abort(), []);

  async function start(file: File): Promise<void> {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'uploading' });
    onPendingChange?.(true);
    try {
      const fileId = await uploadFile(file, {
        category,
        csrfToken,
        signal: controller.signal,
        onProgress: (loaded, total) => {
          if (!controller.signal.aborted)
            setState({
              status: 'uploading',
              progress: total > 0 ? loaded / total : undefined,
            });
        },
      });
      if (controller.signal.aborted) return;
      onChange(fileId);
      setState({ status: 'saved', id: fileId, name: file.name });
    } catch (cause) {
      if (controller.signal.aborted) return;
      setState({
        status: 'failed',
        file,
        message:
          cause instanceof ApiError
            ? cause.message
            : 'The upload failed. Try again.',
        retryable: !(
          cause instanceof ApiError &&
          ['FILE_TOO_LARGE', 'FILE_TYPE_NOT_ALLOWED'].includes(cause.code)
        ),
      });
    } finally {
      request.current = null;
      if (!controller.signal.aborted) onPendingChange?.(false);
    }
  }

  const uploading = state.status === 'uploading';
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept={camera ? 'image/*' : allowedUploadTypes(category)}
        capture={camera ? 'environment' : undefined}
        disabled={disabled || uploading}
        aria-invalid={!!message}
        aria-describedby={message ? id + '-error' : undefined}
        className="block w-full rounded-md border border-input bg-card px-3 py-2.5 file:mr-3 file:font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void start(file);
        }}
      />
      {uploading && (
        <progress
          className="block w-full"
          aria-label={label + ' upload progress'}
          max={1}
          value={state.progress}
        />
      )}
      {message && (
        <p id={id + '-error'} role="alert">
          {message}
        </p>
      )}
      {failure?.retryable && (
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => void start(failure.file)}
        >
          Retry upload
        </Button>
      )}
      {value && (
        <div className="flex items-center gap-2">
          <p role="status">
            {state.status === 'saved' && state.id === value
              ? state.name
              : 'File attached'}
          </p>
          <Button
            type="button"
            variant="ghost"
            disabled={disabled || uploading}
            onClick={() => {
              setState({ status: 'idle' });
              onChange(null);
            }}
          >
            Remove file
          </Button>
        </div>
      )}
    </div>
  );
}
