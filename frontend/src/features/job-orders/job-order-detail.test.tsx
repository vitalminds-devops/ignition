// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import type { JobOrder } from './api';
import { JobOrderDetail } from './job-order-detail';
import { order } from './test-fixtures';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const created = {
  id: 'event-1',
  action: 'CREATE',
  note: null,
  actor: { id: 'user-1', name: 'Ana Reyes' },
  createdAt: '2026-11-20T01:00:00.000Z',
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function show(
  record: JobOrder,
  events: () => Promise<unknown> = () => Promise.resolve([created]),
): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    list: vi.fn().mockResolvedValue([]),
    request: vi.fn((url: string) => {
      if (url.endsWith('/events')) return events();
      return Promise.resolve(url.endsWith('/receipts') ? [] : record);
    }) as ReturnType<typeof getBrowserApi>['request'],
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <JobOrderDetail id="jo-1" csrfToken="csrf" />
    </QueryClientProvider>,
  );
}

it('says no work is recorded instead of listing blank fields (TC-UI-05)', async () => {
  show({ ...order('DRAFT', []), dateStarted: null });
  const work = within(await screen.findByRole('region', { name: 'Work' }));
  expect(work.getByText('No work recorded yet.')).toBeInTheDocument();
  expect(work.queryByText('Diagnosis')).toBeNull();
});

it('lets the keyboard reach the scrolling materials table (TC-UI-11)', async () => {
  show(order('DRAFT', []));
  expect(
    await screen.findByRole('region', { name: 'Materials table' }),
  ).toHaveAttribute('tabindex', '0');
});

it('keeps the line breaks of long text (TC-UI-05)', async () => {
  const text = 'First line\nSecond line';
  show({
    ...order('IN_PROGRESS', []),
    complaint: text,
    diagnosis: text,
    workDescription: text,
    remarks: text,
  });
  await screen.findByRole('region', { name: 'Work' });
  for (const label of [
    'Complaint',
    'Diagnosis',
    'Work description',
    'Remarks',
  ]) {
    const value = screen.getByText(label, {
      selector: 'dt',
    }).nextElementSibling;
    expect(value?.textContent).toBe(text);
    expect(value).toHaveClass('whitespace-pre-wrap');
  }
});

it('leaves who did what to the timeline when it is complete (TC-UI-05)', async () => {
  show(order('IN_PROGRESS', []));
  const timeline = within(
    await screen.findByRole('region', { name: 'Timeline' }),
  );
  expect(await timeline.findByText(/Ana Reyes/)).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'People' })).toBeNull();
});

it.each([
  ['has no Created event', () => Promise.resolve([])],
  ['fails to load', () => Promise.reject(new Error('offline'))],
])('shows People when the timeline %s (TC-UI-05)', async (_, events) => {
  show(order('COMPLETED', []), events);
  const people = within(await screen.findByRole('region', { name: 'People' }));
  expect(people.getByText('Ana Reyes')).toBeInTheDocument();
});
