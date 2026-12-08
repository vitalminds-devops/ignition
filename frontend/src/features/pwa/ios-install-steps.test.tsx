// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IosInstallSteps,
  shouldShowIosInstallSteps,
} from './ios-install-steps';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1';
const IPAD_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';

describe('shouldShowIosInstallSteps', () => {
  it('shows on iPhone Safari in the browser', () => {
    expect(
      shouldShowIosInstallSteps({
        userAgent: IPHONE_SAFARI,
        maxTouchPoints: 5,
        isStandalone: false,
      }),
    ).toBe(true);
  });

  it('shows on iPad Safari, which reports a Mac user agent', () => {
    expect(
      shouldShowIosInstallSteps({
        userAgent: IPAD_SAFARI,
        maxTouchPoints: 5,
        isStandalone: false,
      }),
    ).toBe(true);
  });

  it('hides once added to the home screen', () => {
    expect(
      shouldShowIosInstallSteps({
        userAgent: IPHONE_SAFARI,
        maxTouchPoints: 5,
        isStandalone: true,
      }),
    ).toBe(false);
  });

  it('hides on Chrome for iOS, Android, and desktop Safari', () => {
    expect(
      [
        { userAgent: IPHONE_CHROME, maxTouchPoints: 5 },
        { userAgent: ANDROID_CHROME, maxTouchPoints: 5 },
        { userAgent: IPAD_SAFARI, maxTouchPoints: 0 },
      ].map((env) =>
        shouldShowIosInstallSteps({ ...env, isStandalone: false }),
      ),
    ).toEqual([false, false, false]);
  });
});

describe('IosInstallSteps', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function stubIphoneSafari() {
    vi.stubGlobal('navigator', {
      ...navigator,
      userAgent: IPHONE_SAFARI,
      maxTouchPoints: 5,
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  }

  it('shows the steps and stays dismissed after Dismiss', async () => {
    stubIphoneSafari();
    const { unmount } = render(<IosInstallSteps />);
    expect(
      screen.getByText('Tap Share, then Add to Home Screen.'),
    ).toBeTruthy();

    await userEvent.click(
      screen.getByRole('button', { name: 'Dismiss install steps' }),
    );
    expect(screen.queryByText('Install Ignition')).toBeNull();

    unmount();
    render(<IosInstallSteps />);
    expect(screen.queryByText('Install Ignition')).toBeNull();
  });
});
