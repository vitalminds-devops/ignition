import { act, waitFor } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import { expect, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ApiError } from '@/lib/api-client';

/** Returns to the tab after the session ended: the page's loaded data refreshes, and that fails. */
export async function failRefresh(fetch: Mock): Promise<void> {
  fetch.mockReset().mockRejectedValue(
    new ApiError(401, {
      code: 'UNAUTHENTICATED',
      message: 'Sign in to continue',
    }),
  );
  // Past every staleTime, so the data counts as old.
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000);
  act(() => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  focusManager.setFocused(undefined);
  clock.mockRestore();
}
