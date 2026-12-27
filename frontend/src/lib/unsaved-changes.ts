import { createContext } from 'react';

interface Guard {
  /** The dialog the form is in, or '' for a form on the page itself. */
  scope: string;
  ask: (leave: () => void) => void;
}

/** The dialog around a form, so closing a clean dialog doesn't ask about the page behind it. */
export const LeaveScope = createContext('');

/** Forms with unsaved changes, newest last. */
const guards: Guard[] = [];
let watching = new AbortController();
let isLeaving = false;
let isFollowing = false;
let isRestoring = false;
let isGoing = false;
/** Where the form is, to tell leaving from a jump within the page. */
let page = '';
let entryIndex: number | undefined;

/** Runs `leave` now, or after the user agrees to discard the unsaved changes (in one dialog, or anywhere). */
export function askBeforeLeaving(leave: () => void, scope?: string): void {
  const guard = guards.findLast(
    (item) => scope === undefined || item.scope === scope,
  );
  if (!guard) return leave();
  guard.ask(() => {
    // Leaving the page: offline, the router can load the next page in full, which would warn again.
    if (!scope) isLeaving = true;
    leave();
  });
}

/** For a redirect that must go through, such as after sign-out; `false` when it may not happen. */
export function allowLeaving(isAllowed = true): void {
  isLeaving = isAllowed;
}

/** For a form that keeps its text in the page: true when a named field differs from how it opened. */
export function hasTypedChanges(form: HTMLFormElement): boolean {
  // A saved text can have CRLF line breaks, which the browser turns into LF.
  const clean = (text: string) => text.replace(/\r\n?/g, '\n').trim();
  return [
    ...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[name]'),
  ].some(({ value, defaultValue }) => clean(value) !== clean(defaultValue));
}

export function addGuard(guard: Guard): () => void {
  if (!guards.length) startWatching();
  guards.push(guard);
  return () => {
    guards.splice(guards.indexOf(guard), 1);
    if (!guards.length) watching.abort();
  };
}

function startWatching(): void {
  isLeaving = false;
  isRestoring = false;
  isGoing = false;
  page = pageOf(window.location);
  entryIndex = historyIndex();
  watching = new AbortController();
  const { signal } = watching;
  window.addEventListener('beforeunload', warnBeforeUnload, { signal });
  // Capture: before the router sees the link.
  document.addEventListener('click', holdLink, { capture: true, signal });
}

/** Call before the router starts: listeners on window run in the order they were added. */
export function watchHistory(): void {
  window.addEventListener('popstate', holdHistory);
}

function warnBeforeUnload(event: BeforeUnloadEvent): void {
  if (!isLeaving) event.preventDefault();
}

function holdLink(event: MouseEvent): void {
  if (
    isFollowing ||
    event.button ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  )
    return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link || !leavesPage(link)) return;
  event.preventDefault();
  event.stopPropagation();
  askBeforeLeaving(() => follow(link));
}

/** Downloads, new tabs, and links to a place on this page keep the form open. `data-keeps-changes` marks a link that saves the draft itself. */
function leavesPage(link: HTMLAnchorElement): boolean {
  const url = new URL(link.href);
  return (
    (!link.target || link.target === '_self') &&
    !link.hasAttribute('download') &&
    !link.hasAttribute('data-keeps-changes') &&
    // Another site is a page load, which `beforeunload` covers.
    url.origin === window.location.origin &&
    !url.pathname.startsWith('/api/') &&
    pageOf(url) !== pageOf(window.location)
  );
}

function pageOf({ pathname, search }: URL | Location): string {
  return pathname + search;
}

function follow(link: HTMLAnchorElement): void {
  if (!link.isConnected) {
    // Its menu closed when the question opened.
    window.location.assign(link.href);
    return;
  }
  isFollowing = true;
  link.click();
  isFollowing = false;
}

function historyIndex(): number | undefined {
  // Older browsers don't have it.
  return 'navigation' in window
    ? window.navigation.currentEntry?.index
    : undefined;
}

/** Back and Forward can't be canceled: return to the form's entry first, then ask. */
function holdHistory(event: PopStateEvent): void {
  if (!guards.length) return;
  if (isGoing) {
    isGoing = false;
    return;
  }
  const index = historyIndex();
  if (!isRestoring && pageOf(window.location) === page) {
    // A jump within the page, such as the skip link.
    entryIndex = index;
    return;
  }
  event.stopImmediatePropagation();
  if (isRestoring) {
    isRestoring = false;
    return;
  }
  // Without an index, assume Back.
  const steps =
    index === undefined || entryIndex === undefined ? -1 : index - entryIndex;
  isRestoring = true;
  window.history.go(-steps);
  askBeforeLeaving(() => {
    isGoing = true;
    window.history.go(steps);
  });
}
