export type TutorialId = `page:${string}` | `action:${string}`;
export type TutorialContext = 'app' | 'browser';

// Keeps the shown flag for this visit when browser storage is blocked (ADR-0013).
const seenThisVisit = new Set<string>();

export function getTutorialContext(): TutorialContext {
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true);
  return isStandalone ? 'app' : 'browser';
}

function tutorialKey(userId: string, id: TutorialId): string {
  return `ignition.tutorial.v1.${getTutorialContext()}.${userId}.${id}`;
}

export function hasSeenTutorial(userId: string, id: TutorialId): boolean {
  const key = tutorialKey(userId, id);
  if (seenThisVisit.has(key)) return true;
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function markTutorialSeen(userId: string, id: TutorialId): void {
  const key = tutorialKey(userId, id);
  seenThisVisit.add(key);
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Storage can be disabled by browser settings; the visit still remembers it.
  }
}
