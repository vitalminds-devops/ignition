// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { CompliancePeriod, ComplianceType } from './api';
import { PeriodForm, renewalDates } from './period-dialog';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const request = vi.fn();
const upload = vi.fn();
const onDone = vi.fn();
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const current: CompliancePeriod = {
  id: 'period-1',
  vehicleId: 'vehicle-1',
  type: 'REGISTRATION',
  referenceNumber: 'REG-1',
  startDate: '2025-12-11',
  endDate: '2026-12-10',
  status: 'ACTIVE',
  coverage: 'EXPIRING_SOON',
  document: {
    id: 'doc-1',
    originalName: 'or.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 10,
  },
  crDocument: {
    id: 'doc-2',
    originalName: 'cr.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 10,
  },
  voidReason: null,
  voidedAt: null,
  voidedBy: null,
};

function show(
  period?: CompliancePeriod,
  initialType: ComplianceType = 'REGISTRATION',
  periods = [current],
) {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload,
  });
  const client = new QueryClient();
  const view = (type: ComplianceType) => (
    <QueryClientProvider client={client}>
      <Dialog open>
        <DialogContent>
          <PeriodForm
            vehicleId="vehicle-1"
            type={type}
            periods={periods}
            period={period}
            csrfToken="csrf"
            onDone={onDone}
          />
        </DialogContent>
      </Dialog>
    </QueryClientProvider>
  );
  const { rerender } = render(view(initialType));
  return (type: ComplianceType) => rerender(view(type));
}

it('defaults a renewal to the day after the latest end, for one year (§4.6)', () => {
  expect(renewalDates([current], 'REGISTRATION', '2026-11-30')).toEqual({
    startDate: '2026-12-11',
    endDate: '2027-12-10',
  });
  expect(
    renewalDates(
      [{ ...current, status: 'VOIDED' }],
      'REGISTRATION',
      '2026-11-30',
    ),
  ).toEqual({
    startDate: '2026-11-30',
    endDate: '2027-11-29',
  });
  expect(renewalDates([current], 'INSURANCE', '2026-02-28').startDate).toBe(
    '2026-02-28',
  );
});

const pdf = (name = 'renewal.pdf') =>
  new File(['%PDF-1.4'], name, { type: 'application/pdf' });

it.each([
  ['REGISTRATION', 'Registration number'],
  ['INSURANCE', 'Policy number'],
] as const)(
  'trims the %s reference to its supported limit and preserves the period draft',
  async (type, name) => {
    const period = {
      ...current,
      type,
      ...(type === 'INSURANCE' ? { crDocument: null } : {}),
    };
    request.mockResolvedValueOnce(period);
    show(period, type);
    const reference = screen.getByLabelText(name);
    expect(reference).toHaveAccessibleDescription(
      'Use 50 characters or fewer.',
    );
    const value = 'X'.repeat(50);
    const submit = screen.getByRole('button', { name: 'Save period' });
    fireEvent.change(reference, { target: { value: `  ${value}Y  ` } });
    await userEvent.click(submit);
    expect(reference).toHaveFocus();
    expect(reference).toHaveAttribute('aria-invalid', 'true');
    expect(reference).toHaveValue(`  ${value}Y  `);
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(reference, { target: { value: `  ${value}  ` } });
    await userEvent.click(submit);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/compliance-periods/period-1',
      expect.objectContaining({
        json: expect.objectContaining({ referenceNumber: value }),
      }),
    );
  },
);

it('handles the last supported day and accepts typed dates when the renewal would overflow', async () => {
  expect(
    renewalDates([{ ...current, endDate: '9999-12-31' }], 'REGISTRATION'),
  ).toEqual({
    startDate: '',
    endDate: '',
  });
  const previous = {
    ...current,
    startDate: '9998-06-01',
    endDate: '9999-06-01',
  };
  upload
    .mockResolvedValueOnce({ id: 'or-file' })
    .mockResolvedValueOnce({ id: 'cr-file' });
  request.mockResolvedValueOnce({});
  show(undefined, 'REGISTRATION', [previous]);
  expect(screen.getByText(/next renewal falls outside/)).toBeVisible();
  await userEvent.type(
    screen.getByLabelText('Registration number'),
    'REG-9999',
  );
  await userEvent.type(screen.getByLabelText('Start date'), '9999-06-02');
  await userEvent.type(screen.getByLabelText('End date'), '9999-12-31');
  await userEvent.upload(screen.getByLabelText('OR'), pdf('or.pdf'));
  await userEvent.upload(screen.getByLabelText('CR'), pdf('cr.pdf'));
  await screen.findByText('cr.pdf');
  await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
  expect(request).toHaveBeenCalledWith(
    '/vehicles/vehicle-1/compliance-periods',
    expect.objectContaining({
      json: expect.objectContaining({
        startDate: '9999-06-02',
        endDate: '9999-12-31',
      }),
    }),
  );
});

it('saves a typed historical calendar day and reopens it in the editor', async () => {
  const previous = {
    ...current,
    startDate: '9998-01-01',
    endDate: '9999-12-31',
  };
  upload
    .mockResolvedValueOnce({ id: 'history-or' })
    .mockResolvedValueOnce({ id: 'history-cr' });
  let saved: CompliancePeriod | undefined;
  request.mockImplementationOnce(
    async (
      _path: string,
      {
        json,
      }: {
        json: Pick<
          CompliancePeriod,
          'referenceNumber' | 'startDate' | 'endDate'
        >;
      },
    ) => {
      saved = { ...current, ...json, id: 'history' };
      return saved;
    },
  );
  show(undefined, 'REGISTRATION', [previous]);
  await userEvent.type(
    screen.getByLabelText('Registration number'),
    'LEGACY-1800',
  );
  await userEvent.type(screen.getByLabelText('Start date'), '1800-05-17');
  await userEvent.type(screen.getByLabelText('End date'), '1801-05-16');
  await userEvent.upload(screen.getByLabelText('OR'), pdf('old-or.pdf'));
  await userEvent.upload(screen.getByLabelText('CR'), pdf('old-cr.pdf'));
  await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
  expect(saved).toMatchObject({
    startDate: '1800-05-17',
    endDate: '1801-05-16',
  });
  cleanup();
  show(saved, 'REGISTRATION', [saved!]);
  expect(screen.getByRole('button', { name: 'Start date' })).toHaveTextContent(
    '17 May 1800',
  );
  expect(screen.getByRole('button', { name: 'End date' })).toHaveTextContent(
    '16 May 1801',
  );
});

it('requires the number, the OR, and the CR on a new registration (AC-09.5)', async () => {
  show();
  expect(
    screen.getByRole('heading', { name: 'Add registration period' }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
  expect(await screen.findByText('Enter the number.')).toBeInTheDocument();
  expect(screen.getByText('Attach the OR.')).toBeInTheDocument();
  expect(screen.getByText('Attach the CR.')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('sends the OR and the CR as two files on a new registration (AC-09.5)', async () => {
  upload
    .mockResolvedValueOnce({ id: 'or-file' })
    .mockResolvedValueOnce({ id: 'cr-file' });
  request.mockResolvedValueOnce({});
  show();
  await userEvent.type(screen.getByLabelText('Registration number'), 'REG-2');
  await userEvent.upload(screen.getByLabelText('OR'), pdf('or.pdf'));
  await userEvent.upload(screen.getByLabelText('CR'), pdf('cr.pdf'));
  await screen.findByText('cr.pdf');
  await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
  await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(request).toHaveBeenCalledWith(
    '/vehicles/vehicle-1/compliance-periods',
    expect.objectContaining({
      json: expect.objectContaining({
        type: 'REGISTRATION',
        documentFileId: 'or-file',
        crDocumentFileId: 'cr-file',
      }) as unknown,
    }),
  );
});

it('keeps one document on a new insurance period', async () => {
  show(undefined, 'INSURANCE');
  expect(screen.getByLabelText('Document')).toBeInTheDocument();
  expect(screen.queryByLabelText('CR')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
  expect(await screen.findByText('Attach the document.')).toBeInTheDocument();
});

it('offers optional replacements of the OR and the CR on edit', () => {
  show(current);
  expect(screen.getByLabelText('Replace OR (optional)')).toBeInTheDocument();
  expect(screen.getByLabelText('Replace CR (optional)')).toBeInTheDocument();
});

it('asks for the CR when editing a period saved without one (AC-09.5)', async () => {
  show({ ...current, crDocument: null });
  expect(screen.getByLabelText('CR')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Save period' }));
  expect(await screen.findByText('Attach the CR.')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
});

it('shows an overlap under the date fields and keeps the dialog open', async () => {
  request.mockRejectedValueOnce(
    new ApiError(422, {
      code: 'PERIOD_OVERLAP',
      message: 'Overlaps the period from 2025-12-11 to 2026-12-10.',
      details: [
        {
          field: 'startDate',
          message: 'Overlaps the period from 2025-12-11 to 2026-12-10.',
        },
      ],
    }),
  );
  show(current);
  await userEvent.clear(screen.getByLabelText('Registration number'));
  await userEvent.type(screen.getByLabelText('Registration number'), 'REG-2');
  await userEvent.click(screen.getByRole('button', { name: 'Save period' }));
  expect(
    await screen.findByText(
      'Overlaps the period from 2025-12-11 to 2026-12-10.',
    ),
  ).toBeInTheDocument();
  expect(request).toHaveBeenCalledWith('/compliance-periods/period-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { referenceNumber: 'REG-2' },
  });
  expect(onDone).not.toHaveBeenCalled();
});

it('keeps Save disabled until both replacement uploads finish', async () => {
  const orUpload = Promise.withResolvers<{ id: string }>();
  upload
    .mockReturnValueOnce(orUpload.promise)
    .mockReturnValueOnce(new Promise(() => undefined));
  show(current);
  await userEvent.upload(
    screen.getByLabelText('Replace OR (optional)'),
    pdf('or-new.pdf'),
  );
  await userEvent.upload(
    screen.getByLabelText('Replace CR (optional)'),
    pdf('cr-new.pdf'),
  );
  await act(async () => orUpload.resolve({ id: 'or-new' }));
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Remove file' })).toBeVisible(),
  );
  expect(screen.getByRole('button', { name: 'Save period' })).toBeDisabled();
});

it('uploads replacement documents with the period type and submits their file id', async () => {
  upload.mockResolvedValueOnce({ id: 'replacement-id' });
  show(current);
  await userEvent.upload(screen.getByLabelText('Replace OR (optional)'), pdf());
  await screen.findByText('renewal.pdf');
  const body = upload.mock.calls[0][1].body as FormData;
  expect(body.get('category')).toBe('COMPLIANCE_DOCUMENT');
  expect(body.get('complianceType')).toBe('REGISTRATION');
  await userEvent.click(screen.getByRole('button', { name: 'Save period' }));
  expect(request).toHaveBeenCalledWith('/compliance-periods/period-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { documentFileId: 'replacement-id' },
  });
});

it.each([false, true])(
  'requires a fresh upload after changing type (upload pending: %s)',
  async (pending) => {
    const oldUpload = Promise.withResolvers<{ id: string }>();
    upload
      .mockReturnValueOnce(oldUpload.promise)
      .mockResolvedValueOnce({ id: 'insurance-id' });
    const changeType = show();
    await userEvent.upload(screen.getByLabelText('OR'), pdf());
    if (!pending) {
      await act(async () => oldUpload.resolve({ id: 'registration-id' }));
      expect(screen.getByText('renewal.pdf')).toBeInTheDocument();
    }

    changeType('INSURANCE');
    if (pending) {
      expect((upload.mock.calls[0][1].signal as AbortSignal).aborted).toBe(
        true,
      );
      await act(async () => oldUpload.resolve({ id: 'registration-id' }));
    }
    expect(screen.queryByText('renewal.pdf')).toBeNull();
    await userEvent.type(screen.getByLabelText('Policy number'), 'POL-1');
    await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
    expect(await screen.findByText('Attach the document.')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();

    await userEvent.upload(screen.getByLabelText('Document'), pdf());
    await screen.findByText('renewal.pdf');
    expect(
      (upload.mock.calls[1][1].body as FormData).get('complianceType'),
    ).toBe('INSURANCE');
    await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
    expect(request.mock.calls[0][1].json).toMatchObject({
      type: 'INSURANCE',
      documentFileId: 'insurance-id',
    });
  },
);
