// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { Driver, DriverLicense } from './api';
import { LicenseHistory } from './license-history';
import { currentLicense, fullDriver, migratedLicense } from './test-fixtures';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const request = vi.fn();
const upload = vi.fn();
const list = vi.fn();
const voided: DriverLicense = {
  ...currentLicense,
  id: 'license-3',
  expiresOn: '2044-01-10',
  isCurrent: false,
  voidReason: 'Wrong expiry year',
  voidedAt: '2026-12-01T00:00:00.000Z',
  voidedBy: { id: 'officer-1', name: 'Ana Reyes' },
};

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://ignition.example.test/api/v1');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  request.mockReset();
  upload.mockReset();
  vi.unstubAllEnvs();
});

function show(
  licenses: DriverLicense[],
  { driver = fullDriver, canUpdate = true } = {},
): void {
  list.mockResolvedValue({
    data: licenses,
    meta: { page: 1, pageSize: 20, totalItems: licenses.length, totalPages: 1 },
  });
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <LicenseHistory driver={driver} csrfToken="csrf" canUpdate={canUpdate} />
    </QueryClientProvider>,
  );
}

const entry = async (date: string) =>
  within(
    await screen.findByRole('listitem', { name: `License expiring ${date}` }),
  );

const pdf = (name: string) =>
  new File(['%PDF-1.4'], name, { type: 'application/pdf' });

/** Opens the Expires on calendar and picks the 15th of the month it shows. */
async function pickExpiry(): Promise<void> {
  await userEvent.click(screen.getByRole('button', { name: 'Expires on' }));
  const [day] = screen.getAllByRole('button', { name: /15th/ });
  await userEvent.click(day);
}

it('lists every entry with the current one, voided ones, and who added them (AC-47.3)', async () => {
  show([voided, currentLicense, migratedLicense]);
  const current = await entry('10 Jan 2034');
  expect(current.getByText('Current')).toBeInTheDocument();
  expect(
    current.getByText('Added by Ana Reyes on 24 Nov 2026'),
  ).toBeInTheDocument();
  const wrong = await entry('10 Jan 2044');
  expect(wrong.getByText('Voided')).toBeInTheDocument();
  expect(wrong.getByText('Voided: Wrong expiry year')).toBeInTheDocument();
  expect(wrong.queryByRole('button', { name: 'Edit' })).toBeNull();
  expect(wrong.queryByRole('button', { name: 'Void' })).toBeNull();
  const old = await entry('10 Jan 2029');
  expect(old.getByText('Added before license history')).toBeInTheDocument();
  expect(old.getByText('No images')).toBeInTheDocument();
  expect(old.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
});

it.each([
  ['a role without update', { canUpdate: false }],
  [
    'an anonymized driver',
    { driver: { ...fullDriver, anonymizedAt: '2026-12-01T00:00:00Z' } },
  ],
] as const)('offers no changes for %s', async (_case, options) => {
  show([currentLicense], options);
  const current = await entry('10 Jan 2034');
  expect(current.queryByRole('button', { name: 'Edit' })).toBeNull();
  expect(current.queryByRole('button', { name: 'Void' })).toBeNull();
  expect(
    screen.queryByRole('button', { name: 'Add renewed license' }),
  ).toBeNull();
});

it('offers no renewal for an inactive driver but still lets officers correct entries', async () => {
  show([currentLicense], { driver: { ...fullDriver, isActive: false } });
  expect(
    (await entry('10 Jan 2034')).getByRole('button', { name: 'Edit' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Add renewed license' }),
  ).toBeNull();
});

it('refuses a renewal that does not expire after the current license (AC-47.2)', async () => {
  show([currentLicense]);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Add renewed license' }),
  );
  await pickExpiry();
  await userEvent.click(screen.getByRole('button', { name: 'Add license' }));
  expect(
    await screen.findByText(
      "The expiry date must be after the current license's expiry, 2034-01-10.",
    ),
  ).toBeVisible();
  expect(screen.getByText('Attach the front of the license.')).toBeVisible();
  expect(request).not.toHaveBeenCalled();
});

it('adds a renewal and shows a LICENSE_NOT_LATER answer on Expires on (AC-47.1)', async () => {
  const driver: Driver = { ...fullDriver, licenseExpiresOn: '2020-01-10' };
  upload
    .mockResolvedValueOnce({ id: 'new-front' })
    .mockResolvedValueOnce({ id: 'new-back' });
  request.mockRejectedValueOnce(
    new ApiError(422, {
      code: 'LICENSE_NOT_LATER',
      message:
        "The expiry date must be after the current license's expiry, 2030-01-10.",
      details: [
        {
          field: 'expiresOn',
          message:
            "The expiry date must be after the current license's expiry, 2030-01-10.",
        },
      ],
    }),
  );
  show([{ ...currentLicense, expiresOn: '2020-01-10' }], { driver });
  await userEvent.click(
    await screen.findByRole('button', { name: 'Add renewed license' }),
  );
  await pickExpiry();
  await userEvent.upload(screen.getByLabelText('License front'), pdf('f.pdf'));
  await userEvent.upload(screen.getByLabelText('License back'), pdf('b.pdf'));
  await screen.findByText('b.pdf');
  await userEvent.click(screen.getByRole('button', { name: 'Add license' }));
  expect(request).toHaveBeenCalledWith('/drivers/driver-1/licenses', {
    method: 'POST',
    csrfToken: 'csrf',
    json: {
      expiresOn: expect.stringMatching(/^\d{4}-\d{2}-15$/) as unknown,
      frontFileId: 'new-front',
      backFileId: 'new-back',
    },
  });
  expect(
    await screen.findByText(
      "The expiry date must be after the current license's expiry, 2030-01-10.",
    ),
  ).toBeVisible();

  request.mockResolvedValueOnce({});
  await userEvent.click(screen.getByRole('button', { name: 'Add license' }));
  expect(
    await screen.findByRole('listitem', { name: /License expiring/ }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(list).toHaveBeenCalledTimes(2);
});

it('edits only the replaced image (AC-47.4)', async () => {
  upload.mockResolvedValueOnce({ id: 'replacement-front' });
  request.mockResolvedValueOnce({});
  show([currentLicense]);
  await userEvent.click(
    (await entry('10 Jan 2034')).getByRole('button', { name: 'Edit' }),
  );
  expect(screen.getByText(/replaced image stays on record/)).toBeVisible();
  await userEvent.upload(
    screen.getByLabelText('Replace license front'),
    pdf('new.pdf'),
  );
  await screen.findByText('new.pdf');
  await userEvent.click(screen.getByRole('button', { name: 'Save license' }));
  expect(request).toHaveBeenCalledWith('/driver-licenses/license-2', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { frontFileId: 'replacement-front' },
  });
});

it('voids with a reason and shows a refusal from the API (AC-47.4, BR-41)', async () => {
  request.mockRejectedValueOnce(
    new ApiError(422, {
      code: 'LAST_LICENSE',
      message: "A driver needs at least one license that isn't voided.",
    }),
  );
  show([currentLicense]);
  await userEvent.click(
    (await entry('10 Jan 2034')).getByRole('button', { name: 'Void' }),
  );
  await userEvent.type(screen.getByLabelText('Reason'), 'Entered twice');
  await userEvent.click(screen.getByRole('button', { name: 'Void license' }));
  expect(request).toHaveBeenCalledWith('/driver-licenses/license-2/void', {
    method: 'POST',
    csrfToken: 'csrf',
    json: { reason: 'Entered twice' },
  });
  expect(
    await screen.findByText(
      "A driver needs at least one license that isn't voided.",
    ),
  ).toBeVisible();
});

it('shows a past entry as Expired plain text, like an Ended compliance period (#321)', async () => {
  const expired = { ...currentLicense, expiresOn: '2020-01-10' };
  show([expired, { ...migratedLicense, expiresOn: '2019-01-10' }], {
    driver: { ...fullDriver, licenseStatus: 'EXPIRED' },
  });
  const current = await entry('10 Jan 2020');
  expect(current.getByText('Valid until 10 Jan 2020')).toBeInTheDocument();
  // The driver header carries the Expired badge; the history stays plain.
  expect(current.getByText('Expired 10 Jan 2020')).toHaveClass(
    'text-muted-foreground',
  );
  expect(current.queryByText('Current')).toBeNull();
  const older = await entry('10 Jan 2019');
  expect(older.getByText('Expired 10 Jan 2019')).toBeInTheDocument();
});

it.each([
  ['VALID', 'Current'],
  ['EXPIRING_SOON', 'Expiring soon'],
] as const)(
  'shows a %s current license like a compliance period (#321)',
  async (licenseStatus, label) => {
    show([currentLicense, migratedLicense], {
      driver: { ...fullDriver, licenseStatus },
    });
    expect((await entry('10 Jan 2034')).getByText(label)).toBeInTheDocument();
    // Only the current license carries a status while it's valid.
    expect((await entry('10 Jan 2029')).queryByText(label)).toBeNull();
  },
);

it('asks before a filled renewal is discarded (TC-UI-12)', async () => {
  show([currentLicense]);
  await userEvent.click(
    await screen.findByRole('button', { name: 'Add renewed license' }),
  );
  await pickExpiry();
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('closes as soon as a void is saved, before the list refreshes (TC-UI-12)', async () => {
  show([currentLicense]);
  const current = await entry('10 Jan 2034');
  list.mockReturnValue(new Promise(() => undefined));
  request.mockResolvedValue(currentLicense);
  await userEvent.click(current.getByRole('button', { name: 'Void' }));
  await userEvent.type(screen.getByLabelText('Reason'), 'Wrong year');
  await userEvent.click(screen.getByRole('button', { name: /^Void/ }));
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
