// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { chooseSelectOption, setupRadixDom } from '@/test/radix';
import { SEND_TIMES } from './api';
import type { SystemSettings } from './api';
import { settingsFormSchema } from './schemas';
import { SettingsPage } from './settings-form';

setupRadixDom();

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));

const request = vi.fn();
const saved: SystemSettings = {
  reminderWindowDays: 30,
  reminderSendTime: '07:00',
  lastReminderRun: null,
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function show(): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn(),
    request,
    upload: vi.fn(),
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <SettingsPage csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

it('offers every half hour up to 18:00 and nothing later (TC-13.5)', () => {
  expect(SEND_TIMES).toHaveLength(37);
  expect(SEND_TIMES[0]).toBe('00:00');
  expect(SEND_TIMES[15]).toBe('07:30');
  expect(SEND_TIMES.at(-1)).toBe('18:00');
  const accepts = (reminderSendTime: string): boolean =>
    settingsFormSchema.safeParse({ reminderWindowDays: 30, reminderSendTime })
      .success;
  expect(SEND_TIMES.every(accepts)).toBe(true);
  expect(accepts('18:30')).toBe(false);
  expect(accepts('23:30')).toBe(false);
});

it('saves only the changed settings', async () => {
  request.mockResolvedValueOnce(saved).mockResolvedValueOnce({
    ...saved,
    reminderWindowDays: 45,
    reminderSendTime: '06:30',
  });
  show();
  const input = await screen.findByRole('spinbutton', {
    name: 'Reminder window',
  });
  expect(input).toHaveValue(30);
  await userEvent.clear(input);
  await userEvent.type(input, '45');
  await chooseSelectOption('Reminder email time', '06:30');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await vi.waitFor(() =>
    expect(request).toHaveBeenLastCalledWith('/settings', {
      method: 'PATCH',
      json: { reminderWindowDays: 45, reminderSendTime: '06:30' },
      csrfToken: 'csrf',
    }),
  );
  expect(
    await screen.findByRole('button', { name: 'Save changes' }),
  ).toBeDisabled();
});

it.each([
  ['0', 'Use 1 to 180 days.'],
  ['181', 'Use 1 to 180 days.'],
  ['', 'Enter a number of days.'],
])('refuses a reminder window of "%s"', async (days, message) => {
  request.mockResolvedValueOnce(saved);
  show();
  const input = await screen.findByRole('spinbutton', {
    name: 'Reminder window',
  });
  await userEvent.clear(input);
  if (days) await userEvent.type(input, days);
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
});

it('shows a server field error on its field', async () => {
  request.mockResolvedValueOnce(saved).mockRejectedValueOnce(
    new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message: 'Some fields are invalid.',
      details: [{ field: 'reminderWindowDays', message: 'Too large.' }],
    }),
  );
  show();
  const input = await screen.findByRole('spinbutton', {
    name: 'Reminder window',
  });
  await userEvent.clear(input);
  await userEvent.type(input, '90');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Too large.')).toBeInTheDocument();
});

it('shows the forbidden and error states', async () => {
  request.mockRejectedValueOnce(
    new ApiError(403, { code: 'FORBIDDEN', message: 'No' }),
  );
  show();
  expect(await screen.findByText('Access denied')).toBeInTheDocument();
  cleanup();
  request.mockRejectedValueOnce(
    new ApiError(500, { code: 'INTERNAL_ERROR', message: 'x' }),
  );
  show();
  expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
});
