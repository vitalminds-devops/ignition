// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LIST_SEARCH_DELAY_MS, ListSearch } from './list-search';

beforeEach(() => {
  // Testing Library waits on setTimeout(0) between events, so the clock must still move.
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function show(value = '') {
  const onSearch = vi.fn();
  const props = { label: 'Search vehicles', placeholder: 'Search', onSearch };
  const view = render(<ListSearch {...props} value={value} />);
  const user = userEvent.setup({ delay: null });
  return {
    onSearch,
    user,
    input: screen.getByRole('textbox', { name: 'Search vehicles' }),
    setValue: (next: string) =>
      view.rerender(<ListSearch {...props} value={next} />),
  };
}

it('searches once after typing stops', async () => {
  const { onSearch, user, input } = show();

  await user.type(input, 'nbc ');
  expect(onSearch).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(LIST_SEARCH_DELAY_MS));

  expect(onSearch).toHaveBeenCalledTimes(1);
  expect(onSearch).toHaveBeenCalledWith('nbc');
});

it('searches at once on Enter', async () => {
  const { onSearch, user, input } = show();

  await user.type(input, 'nbc{Enter}');

  expect(onSearch).toHaveBeenCalledWith('nbc');
  act(() => vi.advanceTimersByTime(LIST_SEARCH_DELAY_MS));
  expect(onSearch).toHaveBeenCalledTimes(1);
});

it('does not search when the term is unchanged', async () => {
  const { onSearch, user, input } = show('nbc');

  await user.type(input, ' ');
  act(() => vi.advanceTimersByTime(LIST_SEARCH_DELAY_MS));

  expect(onSearch).not.toHaveBeenCalled();
});

it('shows a search term set elsewhere, such as Clear filters', () => {
  const { input, setValue } = show('nbc');

  setValue('');

  expect(input).toHaveValue('');
});

it('keeps typing that continues while its own search applies', async () => {
  const { onSearch, user, input, setValue } = show();
  await user.type(input, 'nbc');
  act(() => vi.advanceTimersByTime(LIST_SEARCH_DELAY_MS));

  await user.type(input, '1');
  setValue('nbc');

  expect(input).toHaveValue('nbc1');
  expect(onSearch).toHaveBeenCalledTimes(1);
});
