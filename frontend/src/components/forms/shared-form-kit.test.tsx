// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { Combobox } from './combobox';
import {
  ConfirmWarningsDialog,
  useWarningConfirmation,
} from './confirm-warnings-dialog';
import { DatePicker } from './date-picker';
import { DecimalInput, MoneyInput } from './decimal-input';
import { CameraField, FileUploadField } from './file-upload-field';
import { uploadFile } from './file-upload';
import { showFormError } from './form-errors';
import { canReload } from '@/test/can-reload';
import { useIdempotencyKey } from './use-idempotency-key';
import { toast } from 'sonner';

vi.mock('./file-upload', async (original) => ({
  ...(await original<typeof import('./file-upload')>()),
  uploadFile: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('retries an upload and keeps another form value intact', async () => {
  const user = userEvent.setup();
  const mockedUpload = vi.mocked(uploadFile);
  let fail: (error: Error) => void = () => {};
  mockedUpload
    .mockImplementationOnce(async (_file, options) => {
      options.onProgress(25, 100);
      return new Promise<string>((_resolve, reject) => {
        fail = reject;
      });
    })
    .mockResolvedValueOnce('uploaded-file-id');

  function Draft() {
    const [fileId, setFileId] = useState<string | null>(null);
    const [notes, setNotes] = useState('');
    return (
      <form>
        <label>
          Notes{' '}
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        <FileUploadField
          label="Document"
          category="LICENSE_IMAGE"
          value={fileId}
          onChange={setFileId}
          csrfToken="test-only"
        />
        <output aria-label="Submitted file ID">{fileId}</output>
      </form>
    );
  }
  render(<Draft />);
  await user.type(
    screen.getByRole('textbox', { name: 'Notes' }),
    'Keep the draft',
  );
  const file = new File(['fixture'], 'document.pdf', {
    type: 'application/pdf',
  });
  await user.upload(screen.getByLabelText('Document'), file);
  expect(
    screen.getByRole('progressbar', { name: 'Document upload progress' }),
  ).toHaveAttribute('aria-valuenow', '25');
  // A file that isn't in the form yet still counts as a change (TC-UI-12).
  expect(canReload()).toBe(false);
  await act(async () => fail(new Error('Network unavailable')));
  expect(screen.getByRole('alert')).toHaveTextContent('The upload failed');
  expect(canReload()).toBe(false);
  await user.click(screen.getByRole('button', { name: 'Retry upload' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Submitted file ID')).toHaveTextContent(
      'uploaded-file-id',
    ),
  );
  expect(canReload()).toBe(true);
  expect(mockedUpload.mock.calls[1][0]).toBe(file);
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(
    'Keep the draft',
  );
});

it('uploads a file dropped on the field and lets the person remove it', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  vi.mocked(uploadFile).mockResolvedValueOnce('dropped-file-id');
  const { rerender } = render(
    <FileUploadField
      label="Document"
      category="COMPLIANCE_DOCUMENT"
      onChange={onChange}
      csrfToken="test-only"
    />,
  );
  expect(screen.getByText('PDF, JPG, or PNG, up to 5 MB.')).toBeVisible();
  const zone = screen
    .getByText('Choose a file')
    .closest('[data-slot="attachment"]');
  if (!zone) throw new Error('drop zone missing');
  const file = new File(['fixture'], 'or-cr.pdf', { type: 'application/pdf' });
  fireEvent.drop(zone, { dataTransfer: { files: [file] } });
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('dropped-file-id'));
  expect(uploadFile).toHaveBeenCalledWith(
    file,
    expect.objectContaining({ category: 'COMPLIANCE_DOCUMENT' }),
  );
  rerender(
    <FileUploadField
      label="Document"
      category="COMPLIANCE_DOCUMENT"
      value="dropped-file-id"
      onChange={onChange}
      csrfToken="test-only"
    />,
  );
  expect(screen.getByRole('status')).toHaveTextContent('or-cr.pdf');
  await user.click(screen.getByRole('button', { name: 'Remove file' }));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

it('requests the rear camera and passes its picture through the upload field', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  vi.mocked(uploadFile).mockResolvedValueOnce('photo-id');
  render(
    <CameraField
      label="Odometer photo"
      category="ODOMETER_PHOTO"
      onChange={onChange}
      csrfToken="test-only"
    />,
  );
  const input = screen.getByLabelText('Odometer photo');
  expect(input).toHaveAttribute('capture', 'environment');
  expect(input).toHaveAttribute('accept', 'image/*');
  const photo = new File(['fixture'], 'photo.jpg', { type: 'image/jpeg' });
  await user.upload(input, photo);
  await waitFor(() => expect(onChange).toHaveBeenCalledWith('photo-id'));
  expect(uploadFile).toHaveBeenCalledWith(
    photo,
    expect.objectContaining({ category: 'ODOMETER_PHOTO' }),
  );
});

it('keeps the checked, resized photo on the phone when there is no signal', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const onFile = vi.fn();
  const resized = new File(['small'], 'photo.jpg', { type: 'image/jpeg' });
  vi.mocked(uploadFile).mockImplementationOnce(async (_file, options) => {
    options.onPrepared?.(resized);
    throw new TypeError('Unable to upload the file.');
  });
  render(
    <CameraField
      label="Odometer photo"
      category="ODOMETER_PHOTO"
      onChange={onChange}
      onFile={onFile}
      csrfToken="test-only"
    />,
  );

  await user.upload(
    screen.getByLabelText('Odometer photo'),
    new File(['fixture'], 'photo.jpg', { type: 'image/jpeg' }),
  );

  await waitFor(() =>
    expect(onFile).toHaveBeenCalledWith({ file: resized, fileId: null }),
  );
  expect(onChange).toHaveBeenCalledWith(expect.any(String));
  expect(screen.queryByText('The upload failed. Try again.')).toBeNull();
});

it('still refuses a photo of the wrong type without signal', async () => {
  const user = userEvent.setup();
  const onFile = vi.fn();
  vi.mocked(uploadFile).mockRejectedValueOnce(
    new ApiError(422, {
      code: 'FILE_TYPE_NOT_ALLOWED',
      message: 'Choose a supported file type.',
    }),
  );
  render(
    <CameraField
      label="Odometer photo"
      category="ODOMETER_PHOTO"
      onChange={vi.fn()}
      onFile={onFile}
      csrfToken="test-only"
    />,
  );

  await user.upload(
    screen.getByLabelText('Odometer photo'),
    new File(['fixture'], 'photo.jpg', { type: 'image/jpeg' }),
  );

  expect(await screen.findByText('Choose a supported file type.')).toBeTruthy();
  expect(onFile).not.toHaveBeenCalled();
});

it('lists warnings and resends the original body with its acknowledged codes and same key', async () => {
  const user = userEvent.setup();
  const onError = vi.fn();
  const save = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError(422, {
        code: 'CONFIRMATION_REQUIRED',
        message: 'Check the reading.',
        details: [
          {
            code: 'ODOMETER_JUMP',
            field: 'odometer',
            message: 'The reading increased by more than 2,000 km.',
          },
        ],
      }),
    )
    .mockResolvedValueOnce(undefined);
  function Form() {
    const key = useIdempotencyKey();
    const flow = useWarningConfirmation<{ odometer: string }>((body) =>
      save(body, key),
    );
    return (
      <>
        <button onClick={() => void flow.submit({ odometer: '2500.1' })}>
          Save
        </button>
        <ConfirmWarningsDialog
          warnings={flow.confirmation?.warnings ?? null}
          onConfirm={flow.confirm}
          onCancel={flow.cancel}
          onError={onError}
        />
      </>
    );
  }
  render(<Form />);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const dialog = await screen.findByRole('alertdialog', {
    name: 'Review warnings',
  });
  expect(dialog).toHaveTextContent(
    'The reading increased by more than 2,000 km.',
  );
  await user.click(screen.getByRole('button', { name: 'Confirm and save' }));
  expect(save).toHaveBeenNthCalledWith(
    1,
    { odometer: '2500.1' },
    expect.any(String),
  );
  expect(save).toHaveBeenNthCalledWith(
    2,
    { odometer: '2500.1', confirmWarnings: ['ODOMETER_JUMP'] },
    save.mock.calls[0][1],
  );
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});

it('keeps an idempotency key across renders and generates a fresh key for a new form', () => {
  const first = renderHook(useIdempotencyKey);
  const key = first.result.current;
  expect(key).toMatch(/^[\da-f-]{36}$/);
  first.rerender();
  expect(first.result.current).toBe(key);
  first.unmount();
  expect(renderHook(useIdempotencyKey).result.current).not.toBe(key);
});

it('keeps money and decimals as strings at the intended precision', async () => {
  const user = userEvent.setup();
  const setMoney = vi.fn();
  const setQuantity = vi.fn();
  render(
    <>
      <MoneyInput
        label="Amount"
        value="1234567890123456.20"
        onChange={setMoney}
      />
      <DecimalInput label="Quantity" value="0.125" onChange={setQuantity} />
    </>,
  );
  const money = screen.getByRole('textbox', { name: 'Amount (PHP)' });
  expect(money).toHaveAttribute('inputmode', 'decimal');
  await user.type(money, '9');
  expect(setMoney).not.toHaveBeenCalled();
  await user.clear(money);
  expect(setMoney).toHaveBeenCalledWith('');
  const quantity = screen.getByRole('textbox', { name: 'Quantity' });
  expect(quantity).toHaveValue('0.125');
  await user.type(quantity, '4');
  expect(setQuantity).not.toHaveBeenCalled();
  await user.clear(quantity);
  expect(setQuantity).toHaveBeenCalledWith('');
});

it('searches and selects active records only', async () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    configurable: true,
  });
  const user = userEvent.setup();
  const select = vi.fn();
  render(
    <Combobox
      label="Vehicle"
      onChange={select}
      options={[
        { value: 'one', label: 'Service truck' },
        { value: 'two', label: 'Service van', isActive: false },
        { value: 'three', label: 'Office car' },
      ]}
    />,
  );
  await user.click(screen.getByLabelText('Vehicle'));
  await user.type(screen.getByRole('combobox'), 'service');
  expect(
    screen.queryByRole('option', { name: 'Service van' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('option', { name: 'Office car' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: 'Service truck' }));
  expect(select).toHaveBeenCalledWith('one');
});

it('picks the Manila calendar day and respects a date bound', async () => {
  const user = userEvent.setup();
  const select = vi.fn();
  render(
    <DatePicker
      label="Expiry date"
      value="2026-11-24"
      min="2026-11-24"
      onChange={select}
    />,
  );
  await user.click(screen.getByLabelText('Expiry date'));
  expect(screen.getByRole('button', { name: /November 23rd/ })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: /November 25th/ }));
  expect(select).toHaveBeenCalledWith('2026-11-25');
});

it('jumps to a different year and month in an ordinary date picker', async () => {
  const user = userEvent.setup();
  const select = vi.fn();
  render(
    <DatePicker
      label="Purchase date"
      value="2026-11-24"
      max="2026-11-30"
      onChange={select}
    />,
  );

  const trigger = screen.getByLabelText('Purchase date');
  await user.click(trigger);
  await user.selectOptions(screen.getByLabelText('Choose the Year'), '2000');
  await user.selectOptions(screen.getByLabelText('Choose the Month'), 'Feb');
  expect(select).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: /February 29th, 2000/ }));
  expect(select).toHaveBeenCalledExactlyOnceWith('2000-02-29');
  expect(trigger).toHaveFocus();
});

it('shows a date error on the field and links it to the trigger', () => {
  render(
    <DatePicker
      label="Expiry date"
      onChange={vi.fn()}
      error="Enter the expiry date."
    />,
  );
  const trigger = screen.getByLabelText('Expiry date');
  expect(trigger).toHaveAttribute('aria-invalid', 'true');
  expect(trigger).toHaveAccessibleDescription(
    'Choose a date Enter the expiry date.',
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Enter the expiry date.');
});

it('maps known fields and uses the request ID for other API errors', () => {
  const setError = vi.fn();
  showFormError(
    new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message: 'Review the submitted information.',
      requestId: 'trace-id',
      details: [
        { field: 'amount', message: 'Enter an amount.' },
        { field: 'unknown', message: 'Other' },
      ],
    }),
    ['amount'],
    setError,
  );
  expect(setError).toHaveBeenCalledExactlyOnceWith(
    'amount',
    { type: 'server', message: 'Enter an amount.' },
    { shouldFocus: true },
  );
  expect(toast.error).toHaveBeenCalledWith(
    'Review the submitted information.',
    { description: 'Request ID trace-id' },
  );
});
