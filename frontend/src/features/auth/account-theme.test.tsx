// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { ThemeSetting } from '@/features/account-settings/appearance-section';
import { AccountTheme, AccountThemeScript } from './account-theme';

const media = Object.assign(new EventTarget(), { matches: false });

beforeEach(() => {
  media.matches = false;
  vi.stubGlobal('matchMedia', () => media);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

it('renders the inline theme bootstrap only in the initial document', () => {
  const bootstrap = <AccountThemeScript userId="first" />;
  expect(renderToString(bootstrap)).toContain(
    'ignition.account.appearance.first',
  );
  const { container } = render(bootstrap);
  expect(container.querySelector('script')).toBeNull();
});

function openSettings(userId: string) {
  return render(
    <>
      <AccountTheme userId={userId} />
      <ThemeSetting userId={userId} />
    </>,
  );
}

it('restores each account’s preference and clears the active theme on sign-out', () => {
  const first = openSettings('first');
  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(document.documentElement).toHaveClass('dark');
  expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
  first.unmount();
  expect(document.documentElement).not.toHaveClass('dark');

  const second = openSettings('second');
  expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked();
  expect(document.documentElement).not.toHaveClass('dark');
  second.unmount();

  openSettings('first');
  expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
  expect(document.documentElement).toHaveClass('dark');
});

it('responds to device theme changes in System mode', () => {
  openSettings('first');
  fireEvent.click(screen.getByRole('radio', { name: 'System' }));
  expect(document.documentElement).not.toHaveClass('dark');
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event('change'));
  });
  expect(document.documentElement).toHaveClass('dark');
  expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
  fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
  expect(document.documentElement).not.toHaveClass('dark');
});
