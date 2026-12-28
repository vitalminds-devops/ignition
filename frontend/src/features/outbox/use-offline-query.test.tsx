// @vitest-environment jsdom
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriverUserProvider } from './driver-user';
import { readOfflineCopy, saveOfflineCopy } from './offline-copy';
import { useOfflineQuery } from './use-offline-query';

vi.mock('./offline-copy', () => ({
  readOfflineCopy: vi.fn(),
  saveOfflineCopy: vi.fn(),
}));

function Areas({ fetch }: { fetch: () => Promise<string[]> }) {
  const areas = useOfflineQuery({
    queryKey: ['site-areas'],
    name: 'site-areas',
    queryFn: fetch,
  });
  if (areas.isPending) return <p>Loading</p>;
  if (areas.isError) return <p>Needs signal</p>;
  return <p>{areas.data.join(', ')}</p>;
}

function show(fetch: () => Promise<string[]>, userId?: string) {
  const content: ReactNode = <Areas fetch={fetch} />;
  render(
    <QueryClientProvider client={new QueryClient()}>
      {userId ? (
        <DriverUserProvider userId={userId}>{content}</DriverUserProvider>
      ) : (
        content
      )}
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(saveOfflineCopy).mockResolvedValue();
});

afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.resetAllMocks();
});

it('saves what it loaded online for this driver', async () => {
  show(() => Promise.resolve(['Motorpool']), 'user-driver');

  expect(await screen.findByText('Motorpool')).toBeTruthy();
  expect(saveOfflineCopy).toHaveBeenCalledWith('user-driver', 'site-areas', [
    'Motorpool',
  ]);
});

it('shows the copy saved last time when there is no signal, even if opened offline', async () => {
  onlineManager.setOnline(false);
  vi.mocked(readOfflineCopy).mockResolvedValue(['Calapan Port']);

  show(() => Promise.reject(new TypeError('Failed to fetch')), 'user-driver');

  expect(await screen.findByText('Calapan Port')).toBeTruthy();
  expect(readOfflineCopy).toHaveBeenCalledWith('user-driver', 'site-areas');
});

it('says signal is needed when there is no saved copy', async () => {
  vi.mocked(readOfflineCopy).mockResolvedValue(undefined);

  show(() => Promise.reject(new TypeError('Failed to fetch')), 'user-driver');

  expect(await screen.findByText('Needs signal')).toBeTruthy();
});

it('loads by itself when signal returns', async () => {
  onlineManager.setOnline(false);
  vi.mocked(readOfflineCopy).mockResolvedValue(undefined);
  const fetch = vi
    .fn<() => Promise<string[]>>()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValue(['Motorpool']);
  show(fetch, 'user-driver');
  await screen.findByText('Needs signal');

  act(() => onlineManager.setOnline(true));

  expect(await screen.findByText('Motorpool')).toBeTruthy();
});

it('keeps the saved copy on screen when signal returns', async () => {
  onlineManager.setOnline(false);
  vi.mocked(readOfflineCopy).mockResolvedValue(['Calapan Port']);
  const fetch = vi
    .fn<() => Promise<string[]>>()
    .mockRejectedValue(new TypeError('Failed to fetch'));
  show(fetch, 'user-driver');
  await screen.findByText('Calapan Port');

  await act(async () => onlineManager.setOnline(true));

  expect(fetch).toHaveBeenCalledOnce();
  expect(screen.getByText('Calapan Port')).toBeTruthy();
});

it('never uses a saved copy outside the driver pages', async () => {
  show(() => Promise.reject(new TypeError('Failed to fetch')));

  expect(await screen.findByText('Needs signal')).toBeTruthy();
  expect(readOfflineCopy).not.toHaveBeenCalled();
});
