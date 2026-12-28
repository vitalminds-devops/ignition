'use client';

import {
  Camera,
  FileText,
  RotateCw,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { DragEvent, JSX } from 'react';
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentDescription,
  AttachmentMedia,
  AttachmentTitle,
  AttachmentTrigger,
} from '@/components/ui/attachment';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import type { ComplianceType } from '@/features/compliance/api';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { describedBy, FormField } from './form-field';
import { UnsavedChanges } from './unsaved-changes';
import {
  allowedUploadTypes,
  describeUploadRule,
  uploadFile,
} from './file-upload';
import type { FileCategory } from './file-upload';

interface FileUploadFieldProps {
  category: FileCategory;
  complianceType?: ComplianceType;
  label: string;
  csrfToken: string;
  value?: string | null;
  onChange: (value: string | null) => void;
  onPendingChange?: (pending: boolean) => void;
  disabled?: boolean;
  error?: string;
  /**
   * Driver forms that work offline (AC-42.1): gets the resized file, with its
   * upload id or null when there's no signal. Without signal the field then
   * takes a local id instead of failing.
   */
  onFile?: (photo: { file: File; fileId: string | null } | null) => void;
  /** The attached photo is kept on the phone, not uploaded yet. */
  isOnPhone?: boolean;
}

type UploadState =
  | { status: 'idle' }
  | { status: 'uploading'; name: string; progress?: number }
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
  complianceType,
  label,
  csrfToken,
  value,
  onChange,
  onPendingChange,
  disabled,
  error,
  onFile,
  isOnPhone,
  camera,
}: FileUploadFieldProps & { camera?: boolean }): JSX.Element {
  const id = useId();
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<UploadState>({ status: 'idle' });
  const [isDragging, setIsDragging] = useState(false);
  useEffect(() => () => request.current?.abort(), []);

  async function start(file: File): Promise<void> {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'uploading', name: file.name });
    onPendingChange?.(true);
    const kept: { file?: File } = {};
    try {
      const fileId = await uploadFile(file, {
        category,
        complianceType,
        csrfToken,
        signal: controller.signal,
        onProgress: (loaded, total) => {
          if (!controller.signal.aborted)
            setState({
              status: 'uploading',
              name: file.name,
              progress: total > 0 ? loaded / total : undefined,
            });
        },
        onPrepared: (resized) => {
          kept.file = resized;
        },
      });
      if (controller.signal.aborted) return;
      if (kept.file) onFile?.({ file: kept.file, fileId });
      onChange(fileId);
      setState({ status: 'saved', id: fileId, name: file.name });
    } catch (cause) {
      if (controller.signal.aborted) return;
      // No signal: the checked, resized photo stays on the phone under a local id.
      const isOffline =
        cause instanceof TypeError || cause instanceof DOMException;
      if (onFile && kept.file && isOffline) {
        const localId = crypto.randomUUID();
        onFile({ file: kept.file, fileId: null });
        onChange(localId);
        setState({ status: 'saved', id: localId, name: file.name });
        return;
      }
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

  const isUploading = state.status === 'uploading';
  const isLocked = disabled || isUploading;
  const failure = state.status === 'failed' ? state : undefined;
  const hint = describeUploadRule(category);
  const idlePrompt = camera ? 'Opens the camera' : 'or drop it here';

  function drop(event: DragEvent<HTMLDivElement>): void {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !isLocked) void start(file);
  }

  function clear(): void {
    setState({ status: 'idle' });
    onFile?.(null);
    onChange(null);
  }

  return (
    <FormField id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        type="file"
        className="sr-only"
        accept={camera ? 'image/*' : allowedUploadTypes(category)}
        capture={camera ? 'environment' : undefined}
        disabled={isLocked}
        aria-invalid={!!error || !!failure}
        aria-describedby={describedBy(id, { hint, error })}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void start(file);
        }}
      />
      {state.status === 'uploading' && (
        <Attachment state="uploading" className="w-full">
          <AttachmentMedia>
            <Spinner />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>{state.name}</AttachmentTitle>
            <AttachmentDescription>
              Uploading
              {state.progress !== undefined &&
                ` ${Math.round(state.progress * 100)}%`}
            </AttachmentDescription>
          </AttachmentContent>
          <Progress
            className="h-1 basis-full"
            aria-label={label + ' upload progress'}
            value={
              state.progress === undefined
                ? null
                : Math.round(state.progress * 100)
            }
          />
        </Attachment>
      )}
      {failure && (
        <Attachment state="error" className="w-full">
          <AttachmentMedia>
            <TriangleAlert aria-hidden />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>{failure.file.name}</AttachmentTitle>
            <AttachmentDescription role="alert" className="whitespace-normal">
              {failure.message}
            </AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            {failure.retryable && (
              <AttachmentAction
                aria-label="Retry upload"
                disabled={disabled}
                onClick={() => void start(failure.file)}
              >
                <RotateCw aria-hidden />
              </AttachmentAction>
            )}
            <AttachmentAction
              aria-label="Choose another file"
              disabled={disabled}
              onClick={() => setState({ status: 'idle' })}
            >
              <X aria-hidden />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
      )}
      {state.status !== 'uploading' && !failure && value && (
        <Attachment className="w-full">
          <AttachmentMedia>
            <FileText aria-hidden />
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle role="status">
              {state.status === 'saved' && state.id === value
                ? state.name
                : 'File attached'}
            </AttachmentTitle>
            <AttachmentDescription>
              {isOnPhone ? 'Saved on this phone' : 'Uploaded'}
            </AttachmentDescription>
          </AttachmentContent>
          <AttachmentActions>
            <AttachmentAction
              aria-label="Remove file"
              disabled={isLocked}
              onClick={clear}
            >
              <X aria-hidden />
            </AttachmentAction>
          </AttachmentActions>
        </Attachment>
      )}
      {state.status === 'idle' && !value && (
        <Attachment
          state="idle"
          className={cn(
            'w-full border-input bg-fill/40 [:focus-visible+&]:border-subtle-foreground [:focus-visible+&]:ring-[3px] [:focus-visible+&]:ring-ring/12',
            isDragging && 'border-foreground bg-fill',
            error && 'border-danger bg-danger-tint',
            isLocked && 'opacity-50',
          )}
          onDragOver={(event) => {
            event.preventDefault();
            if (!isLocked) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={drop}
        >
          <AttachmentMedia className="bg-card">
            {camera ? <Camera aria-hidden /> : <Upload aria-hidden />}
          </AttachmentMedia>
          <AttachmentContent>
            <AttachmentTitle>
              {camera ? 'Take a photo' : 'Choose a file'}
            </AttachmentTitle>
            <AttachmentDescription>
              {isDragging ? 'Release to upload' : idlePrompt}
            </AttachmentDescription>
          </AttachmentContent>
          <AttachmentTrigger asChild>
            <label
              htmlFor={id}
              aria-hidden
              className={cn(isLocked ? 'cursor-not-allowed' : 'cursor-pointer')}
            />
          </AttachmentTrigger>
        </Attachment>
      )}
      {/* The form doesn't have the file yet. */}
      <UnsavedChanges when={isUploading || !!failure} />
    </FormField>
  );
}
