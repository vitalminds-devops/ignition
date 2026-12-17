// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { uploadFile } from '@/components/forms/file-upload';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { CompliancePeriod } from './api';
import { PeriodForm, renewalDates } from './period-dialog';

setupRadixDom();

vi.mock('@/components/forms/file-upload', async (load) => ({
  ...(await load<typeof import('@/components/forms/file-upload')>()),
  uploadFile: vi.fn(),
}));

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const request = vi.fn();
const onDone = vi.fn();
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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
  type: CompliancePeriod['type'] = 'REGISTRATION',
): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Dialog open>
        <DialogContent>
          <PeriodForm
            vehicleId="vehicle-1"
            type={type}
            periods={[current]}
            period={period}
            csrfToken="csrf"
            onDone={onDone}
          />
        </DialogContent>
      </Dialog>
    </QueryClientProvider>,
  );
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

const pdf = (name: string) =>
  new File(['%PDF-1.4'], name, { type: 'application/pdf' });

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
  vi.mocked(uploadFile)
    .mockResolvedValueOnce('or-file')
    .mockResolvedValueOnce('cr-file');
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
  let finishOr: (id: string) => void = () => undefined;
  vi.mocked(uploadFile)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOr = resolve;
        }),
    )
    .mockImplementationOnce(() => new Promise(() => undefined));
  show(current);
  await userEvent.upload(
    screen.getByLabelText('Replace OR (optional)'),
    pdf('or-new.pdf'),
  );
  await userEvent.upload(
    screen.getByLabelText('Replace CR (optional)'),
    pdf('cr-new.pdf'),
  );
  finishOr('or-new');
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Remove file' })).toBeVisible(),
  );
  expect(screen.getByRole('button', { name: 'Save period' })).toBeDisabled();
});
