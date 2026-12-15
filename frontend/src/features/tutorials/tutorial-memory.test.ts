// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasSeenTutorial, markTutorialSeen } from './tutorial-memory';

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
});
