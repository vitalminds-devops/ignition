// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { Driver } from './api';
import { DriverForm, driverPayload } from './driver-form';
import { driverFormSchema, LICENSE_FIELDS, PERSON_FIELDS } from './schemas';
import { fullDriver } from './test-fixtures';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
const onSaved = vi.fn();
const request = vi.fn();
const list = vi.fn().mockResolvedValue({
  data: [],
  meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 1 },
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

function show(driver?: Driver): void {
  vi.mocked(getBrowserApi).mockReturnValue({ list, request, upload: vi.fn() });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <DriverForm
        driver={driver}
        csrfToken="csrf"
        onSaved={onSaved}
        onCancel={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

it('shows the stored contact number in the local 09 format', () => {
  show(fullDriver);
  expect(screen.getByLabelText('Contact number')).toHaveValue('09171234567');
});

it('trims the supported names and license limits and focuses the first invalid tab', async () => {
  show(fullDriver);
  request.mockResolvedValueOnce(fullDriver);
  const fields = [
    { label: 'First name', key: 'firstName', limit: 100, tab: 'Person' },
    { label: 'Middle name', key: 'middleName', limit: 100, tab: 'Person' },
    { label: 'Last name', key: 'lastName', limit: 100, tab: 'Person' },
    {
      label: 'License number',
      key: 'licenseNumber',
      limit: 30,
      tab: 'License',
    },
  ];
  const selectTab = (name: string) =>
    userEvent.click(screen.getByRole('tab', { name }));
  const save = () =>
    userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const values: Record<string, string> = {};
  for (const { label, key, limit, tab } of fields) {
    await selectTab(tab);
    const input = screen.getByLabelText(new RegExp(`^${label}`));
    expect(input).toHaveAccessibleDescription(
      `Use ${limit} characters or fewer.`,
    );
    const exact = 'X'.repeat(limit);
    const invalid = `  ${exact}Y  `;
    fireEvent.change(input, { target: { value: invalid } });
    await selectTab(tab === 'Person' ? 'License' : 'Person');
    await save();
    expect(screen.getByRole('tab', { name: tab })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveValue(invalid);
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: `  ${exact}  ` } });
    values[key] = exact;
  }
  await save();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/drivers/driver-1',
    expect.objectContaining({ json: values }),
  );
});

it.each(['9171234567', '0817 123 4567', '+63917123456'])(
  'refuses the contact number %s (AC-25.1)',
  async (contact) => {
    show(fullDriver);
    const input = screen.getByLabelText('Contact number');
    await userEvent.clear(input);
    await userEvent.type(input, contact);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText('Enter 09XXXXXXXXX or +639XXXXXXXXX.'),
    ).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  },
);

it('sends an accepted contact number without spaces', async () => {
  request.mockResolvedValueOnce(fullDriver);
  show(fullDriver);
  const input = screen.getByLabelText('Contact number');
  await userEvent.clear(input);
  await userEvent.type(input, '0918 111 2222');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith('/drivers/driver-1', {
    method: 'PATCH',
    json: { contactNumber: '09181112222' },
    csrfToken: 'csrf',
  });
  expect(onSaved).toHaveBeenCalledWith(fullDriver);
});

it('saves a legacy driver edit and corrects the birthdate across Manila midnight', async () => {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout'],
    shouldAdvanceTime: true,
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  vi.setSystemTime(new Date('2026-11-20T15:59:00.000Z'));
  const legacy = { ...fullDriver, birthdate: '2008-11-25' };
  request.mockResolvedValue(legacy);
  show(legacy);
  const contact = screen.getByLabelText('Contact number');
  await user.clear(contact);
  await user.type(contact, '09181112222');
  const save = screen.getByRole('button', { name: 'Save changes' });
  await user.click(save);
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/drivers/driver-1',
    expect.objectContaining({
      method: 'PATCH',
      json: { contactNumber: '09181112222' },
    }),
  );
  // Select an initially valid correction and exercise the submit-time rule after a clock change.
  await user.click(screen.getByRole('button', { name: 'Birthdate' }));
  const priorDay = screen.getByRole('button', { name: /November 20th, 2008/ });
  await user.click(priorDay);
  vi.setSystemTime(new Date('2026-11-19T15:59:00.000Z'));
  await user.click(save);
  expect(screen.getByRole('button', { name: 'Birthdate' })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  expect(contact).toHaveValue('09181112222');
  expect(request).toHaveBeenCalledTimes(1);

  cleanup();
  vi.setSystemTime(new Date('2026-11-20T15:59:00.000Z'));
  show({ ...legacy, contactNumber: '09181112222' });
  const retainedContact = screen.getByLabelText('Contact number');
  await user.clear(retainedContact);
  await user.type(retainedContact, '09182223333');
  await user.click(screen.getByRole('button', { name: 'Birthdate' }));
  const today = () =>
    screen.getByRole('button', { name: /November 21st, 2008/ });
  expect(today()).toBeDisabled();
  act(() => vi.advanceTimersByTime(120_000));
  expect(today()).toBeEnabled();
  await user.click(today());
  expect(retainedContact).toHaveValue('09182223333');
  await user.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenLastCalledWith(
    '/drivers/driver-1',
    expect.objectContaining({
      method: 'PATCH',
      json: { contactNumber: '09182223333', birthdate: '2008-11-21' },
    }),
  );
});

it('saves an unrelated edit to an imported license and validates a replacement', async () => {
  const imported = { ...fullDriver, licenseNumber: '---' };
  request.mockResolvedValueOnce({ ...imported, contactNumber: '09181112222' });
  show(imported);
  const contact = screen.getByLabelText('Contact number');
  const save = screen.getByRole('button', { name: 'Save changes' });
  await userEvent.clear(contact);
  await userEvent.type(contact, '09181112222');
  await userEvent.click(save);
  expect(request).toHaveBeenCalledExactlyOnceWith('/drivers/driver-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { contactNumber: '09181112222' },
  });
  await userEvent.click(screen.getByRole('tab', { name: 'License' }));
  const license = screen.getByLabelText('License number');
  await userEvent.clear(license);
  await userEvent.type(license, '...');
  await userEvent.click(save);
  expect(license).toHaveAttribute('aria-invalid', 'true');
  expect(request).toHaveBeenCalledTimes(1);
  await userEvent.clear(license);
  await userEvent.type(license, 'N01-12-345678');
  request.mockResolvedValueOnce({
    ...imported,
    licenseNumber: 'N01-12-345678',
  });
  await userEvent.click(save);
  expect(request).toHaveBeenLastCalledWith(
    '/drivers/driver-1',
    expect.objectContaining({
      json: expect.objectContaining({ licenseNumber: 'N01-12-345678' }),
    }),
  );
});

it('refuses an issue date on or after the current expiry and opens the License tab (AC-25.3)', async () => {
  show({
    ...fullDriver,
    licenseIssuedOn: '2024-01-10',
    licenseExpiresOn: '2024-01-10',
  });
  expect(screen.getByRole('tab', { name: 'Person' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(
    await screen.findByText(
      "The issue date must be before the current license's expiry.",
    ),
  ).toBeVisible();
  expect(screen.getByRole('tab', { name: 'License' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(request).not.toHaveBeenCalled();
});

it('refuses an issue date in the future or before birth, for changed dates only (TC-BR-44)', () => {
  const messages = (original: object, values: object) => {
    const driver = { ...fullDriver, ...original };
    const result = driverFormSchema(driver).safeParse({
      ...Object.fromEntries(
        [...PERSON_FIELDS, ...LICENSE_FIELDS].map((name) => [
          name,
          { ...driver, partnerId: '' }[name as 'partnerId'] ?? '',
        ]),
      ),
      ...values,
    });
    return result.error?.issues.map(({ message }) => message) ?? [];
  };
  expect(messages({}, { licenseIssuedOn: '1990-05-20' })).toEqual([
    'The issue date must be after the birthdate.',
  ]);
  expect(messages({}, { licenseIssuedOn: '2033-01-01' })).toEqual([
    'Choose today or an earlier date.',
  ]);
  expect(
    messages({ birthdate: '2025-01-01', licenseIssuedOn: '2024-01-10' }, {}),
  ).toEqual([]);
});

it('leaves the expiry and images to the License history on edit (AC-47.5)', async () => {
  // An anonymized or imported driver can have no images; the edit still saves.
  const noImages = { ...fullDriver, licenseFront: null, licenseBack: null };
  request.mockResolvedValueOnce({
    ...noImages,
    licenseType: 'NON_PROFESSIONAL',
  });
  show(noImages);
  await userEvent.click(screen.getByRole('tab', { name: 'License' }));
  expect(screen.queryByText('Expires on')).not.toBeInTheDocument();
  expect(screen.queryByText('License front')).not.toBeInTheDocument();
  expect(screen.queryByText('License back')).not.toBeInTheDocument();
  expect(
    screen.getByText(
      'Renew or correct the expiry and images in the License history.',
    ),
  ).toBeVisible();
  await userEvent.click(screen.getByLabelText('Non-professional'));
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledExactlyOnceWith('/drivers/driver-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { licenseType: 'NON_PROFESSIONAL' },
  });
});

it('requires names, dates, license, and both images on a new driver', async () => {
  show();
  await userEvent.click(screen.getByRole('button', { name: 'Add driver' }));
  expect(await screen.findByText('Enter the first name.')).toBeInTheDocument();
  expect(screen.getByText('Choose the birthdate.')).toBeInTheDocument();
  expect(screen.getByText('Choose the license type.')).toBeInTheDocument();
  expect(
    screen.getByText('Attach the front of the license.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText('Attach the back of the license.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: 'Person' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

it('shows a license number already in use on its field (AC-25.2)', async () => {
  request.mockRejectedValueOnce(
    new ApiError(409, {
      code: 'CONFLICT',
      message: 'This license number is already used by another driver.',
      details: [
        {
          field: 'licenseNumber',
          message: 'This license number is already used by another driver.',
        },
      ],
    }),
  );
  show(fullDriver);
  await userEvent.type(screen.getByLabelText('License number'), '0');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(
    await screen.findByText(
      'This license number is already used by another driver.',
    ),
  ).toBeVisible();
  expect(screen.getByRole('tab', { name: 'License' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

it('opens the Person tab and focuses Birthdate for a server field error', async () => {
  const message = 'Choose a birthdate before today.';
  request.mockRejectedValueOnce(
    new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message: 'Some fields are invalid.',
      details: [{ field: 'birthdate', message }],
    }),
  );
  show(fullDriver);
  await userEvent.click(screen.getByRole('tab', { name: 'License' }));
  await userEvent.type(screen.getByLabelText('License number'), '0');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  const birthdate = await screen.findByRole('button', { name: 'Birthdate' });
  await waitFor(() => expect(birthdate).toHaveFocus());
  expect(birthdate).toHaveAccessibleDescription(
    expect.stringContaining(message),
  );
});

it('sends only changed fields on edit and clears blank nullable fields', () => {
  const values = {
    ...fullDriver,
    middleName: '',
    partnerId: '',
    licenseIssuedOn: '',
    licenseFrontFileId: 'file-front',
    licenseBackFileId: 'file-back',
  };
  expect(
    driverPayload(values as never, {
      middleName: true,
      partnerId: true,
      licenseIssuedOn: true,
    }),
  ).toEqual({ middleName: null, partnerId: null, licenseIssuedOn: null });
});

it('saves an edit when a driver has no license issue date', async () => {
  const driver = { ...fullDriver, licenseIssuedOn: null };
  request.mockResolvedValueOnce(driver);
  show(driver);
  await userEvent.type(screen.getByLabelText('License number'), '0');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(request).toHaveBeenCalledWith('/drivers/driver-1', {
    method: 'PATCH',
    json: { licenseNumber: driver.licenseNumber + '0' },
    csrfToken: 'csrf',
  });
});
