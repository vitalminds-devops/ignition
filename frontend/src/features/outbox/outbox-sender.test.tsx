// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OutboxSender } from './outbox-sender';
import { OUTBOX_CHANGED } from './outbox-store';

const sendOutbox = vi.hoisted(() => vi.fn());
vi.mock('./send-outbox', () => ({ sendOutbox }));

afterEach(() => {
  cleanup();
  sendOutbox.mockReset();
  vi.restoreAllMocks();
});

function show(client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <OutboxSender />
    </QueryClientProvider>,
  );
}

it('sends on app open and whenever signal returns, until unmounted', () => {
  sendOutbox.mockResolvedValue('DONE');
  const { unmount } = show();
  expect(sendOutbox).toHaveBeenCalledTimes(1);

  window.dispatchEvent(new Event('online'));
  expect(sendOutbox).toHaveBeenCalledTimes(2);

  unmount();
  window.dispatchEvent(new Event('online'));
  expect(sendOutbox).toHaveBeenCalledTimes(2);
});

it('reloads trips and car washes when the outbox changes online, not offline', () => {
  sendOutbox.mockResolvedValue('DONE');
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const onLine = vi.spyOn(navigator, 'onLine', 'get');
  show(client);

  onLine.mockReturnValue(false);
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
  expect(invalidate).not.toHaveBeenCalled();

  onLine.mockReturnValue(true);
  window.dispatchEvent(new Event(OUTBOX_CHANGED));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['checklists'] });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: ['car-washes', 'list'],
  });
});
