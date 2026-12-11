// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { CompliancePeriod } from './api';
import { PeriodForm, renewalDates } from './period-dialog';

setupRadixDom();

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
  voidReason: null,
  voidedAt: null,
  voidedBy: null,
};

function show(period?: CompliancePeriod): void {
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
            type="REGISTRATION"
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

it('requires the number and the document on create', async () => {
  show();
  expect(
    screen.getByRole('heading', { name: 'Add registration period' }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Add period' }));
  expect(await screen.findByText('Enter the number.')).toBeInTheDocument();
  expect(screen.getByText('Attach the document.')).toBeInTheDocument();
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
