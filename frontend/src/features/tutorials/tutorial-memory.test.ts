// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasSeenTutorial,
  markTutorialSeen,
  resetTutorials,
} from './tutorial-memory';

function stubStandalone(matches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: matches && query === '(display-mode: standalone)',
    })),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('tutorial memory', () => {
  it('remembers a tutorial per account and id', () => {
    stubStandalone(false);
    markTutorialSeen('u1', 'page:vehicles');

    expect(hasSeenTutorial('u1', 'page:vehicles')).toBe(true);
    expect(hasSeenTutorial('u2', 'page:vehicles')).toBe(false);
    expect(hasSeenTutorial('u1', 'action:vehicle.create')).toBe(false);
  });

  it('keeps the installed app separate from the browser', () => {
    stubStandalone(true);
    markTutorialSeen('u3', 'page:vehicles');

    expect(
      localStorage.getItem('ignition.tutorial.v1.app.u3.page:vehicles'),
    ).toBe('1');
    stubStandalone(false);
    expect(hasSeenTutorial('u3', 'page:vehicles')).toBe(false);
  });

  it('remembers for the visit when storage is blocked', () => {
    stubStandalone(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => markTutorialSeen('u4', 'page:fuel')).not.toThrow();
    expect(hasSeenTutorial('u4', 'page:fuel')).toBe(true);
  });

  it('forgets only this account’s tutorials', () => {
    stubStandalone(false);
    markTutorialSeen('reset-1', 'page:vehicles');
    markTutorialSeen('reset-1', 'action:account.sign-out');
    markTutorialSeen('reset-2', 'page:vehicles');

    resetTutorials('reset-1');

    expect(hasSeenTutorial('reset-1', 'page:vehicles')).toBe(false);
    expect(hasSeenTutorial('reset-1', 'action:account.sign-out')).toBe(false);
    expect(hasSeenTutorial('reset-2', 'page:vehicles')).toBe(true);
  });

  it('forgets tutorials when browser storage is blocked', () => {
    stubStandalone(false);
    vi.stubGlobal('localStorage', {
      get length(): number {
        throw new Error('blocked');
      },
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      clear: () => undefined,
    });
    markTutorialSeen('reset-3', 'page:vehicles');

    resetTutorials('reset-3');

    expect(hasSeenTutorial('reset-3', 'page:vehicles')).toBe(false);
  });
});
