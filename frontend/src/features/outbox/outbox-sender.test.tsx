// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OutboxSender } from './outbox-sender';

const sendOutbox = vi.hoisted(() => vi.fn());
vi.mock('./send-outbox', () => ({ sendOutbox }));

afterEach(() => {
  cleanup();
  sendOutbox.mockReset();
});

it('sends on app open and whenever signal returns, until unmounted', () => {
  sendOutbox.mockResolvedValue('DONE');
  const { unmount } = render(<OutboxSender />);
  expect(sendOutbox).toHaveBeenCalledTimes(1);

  window.dispatchEvent(new Event('online'));
  expect(sendOutbox).toHaveBeenCalledTimes(2);

  unmount();
  window.dispatchEvent(new Event('online'));
  expect(sendOutbox).toHaveBeenCalledTimes(2);
});
