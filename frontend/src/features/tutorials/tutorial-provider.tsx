'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { TutorialLayer } from './tutorial-layer';
import { hasSeenTutorial, markTutorialSeen } from './tutorial-memory';
import type { TutorialId } from './tutorial-memory';
import { isAnchorAvailable } from './tutorial-model';
import type {
  ActiveTutorial,
  TutorialDefinition,
  TutorialStep,
} from './tutorial-model';

export interface TutorialControls {
  registered: TutorialDefinition[];
  active: ActiveTutorial | null;
  /** Returns false when none of the steps' controls are shown. */
  start(id: TutorialId, opts?: { returnFocus?: HTMLElement | null }): boolean;
  hasSeen(id: TutorialId): boolean;
  next(): void;
  back(): void;
  close(): void;
  register(def: TutorialDefinition): () => void;
}

const TutorialContext = createContext<TutorialControls | null>(null);

function focusedElement(): HTMLElement | null {
  return document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
}

function isDialogOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
    ) !== null
  );
}

function canReplace(
  current: ActiveTutorial | null,
  next: TutorialDefinition,
): boolean {
  if (!current) return true;
  return current.def.kind === 'page' && next.kind === 'form';
}

function findStep(
  tutorial: ActiveTutorial,
  direction: 1 | -1,
): number | undefined {
  for (
    let index = tutorial.index + direction;
    index >= 0 && index < tutorial.steps.length;
    index += direction
  ) {
    if (isAnchorAvailable(tutorial.steps[index].target)) return index;
  }
  return undefined;
}

const WATCHED_ATTRIBUTES = ['data-tour', 'hidden', 'class', 'style'];

/**
 * Starts first-use tutorials whose controls render after they register, such
 * as Dialog content in a portal or a list that is still loading.
 * `tryStart` returns true once an id needs no more watching.
 */
function useDeferredStarts(tryStart: (id: TutorialId) => boolean): {
  add(id: TutorialId): void;
  remove(id: TutorialId): void;
} {
  const pending = useRef(new Set<TutorialId>());
  const observer = useRef<MutationObserver | null>(null);
  const frame = useRef(0);
  const tryStartRef = useRef(tryStart);
  useEffect(() => {
    tryStartRef.current = tryStart;
  }, [tryStart]);

  const stop = useCallback(() => {
    observer.current?.disconnect();
    observer.current = null;
    cancelAnimationFrame(frame.current);
  }, []);
  useEffect(() => stop, [stop]);

  return useMemo(() => {
    const check = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        for (const id of pending.current)
          if (tryStartRef.current(id)) pending.current.delete(id);
        if (pending.current.size === 0) stop();
      });
    };
    return {
      add(id) {
        pending.current.add(id);
        if (observer.current) return;
        observer.current = new MutationObserver(check);
        observer.current.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: WATCHED_ATTRIBUTES,
        });
      },
      remove(id) {
        pending.current.delete(id);
        if (pending.current.size === 0) stop();
      },
    };
  }, [stop]);
}

export function TutorialProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [registered, setRegistered] = useState<TutorialDefinition[]>([]);
  const [active, setActiveState] = useState<ActiveTutorial | null>(null);
  const activeRef = useRef<ActiveTutorial | null>(null);
  const registry = useRef(new Map<TutorialId, TutorialDefinition>());

  const setActive = useCallback((next: ActiveTutorial | null) => {
    activeRef.current = next;
    setActiveState(next);
  }, []);

  const begin = useCallback(
    (def: TutorialDefinition, returnFocus: HTMLElement | null) => {
      const steps = def.steps.filter((step) => isAnchorAvailable(step.target));
      if (steps.length === 0) return false;
      markTutorialSeen(userId, def.id);
      setActive({ def, steps, index: 0, returnFocus });
      return true;
    },
    [userId, setActive],
  );

  const tryDeferredStart = useCallback(
    (id: TutorialId) => {
      const def = registry.current.get(id);
      if (!def || hasSeenTutorial(userId, id)) return true;
      if (!canReplace(activeRef.current, def)) return false;
      // A page tour that becomes ready late must not cover a form the user is working in.
      if (def.kind === 'page' && isDialogOpen()) return false;
      return begin(def, focusedElement());
    },
    [userId, begin],
  );
  const deferred = useDeferredStarts(tryDeferredStart);

  const register = useCallback(
    (def: TutorialDefinition) => {
      registry.current.set(def.id, def);
      setRegistered([...registry.current.values()]);
      const shouldStart =
        def.kind !== 'immediate' &&
        canReplace(activeRef.current, def) &&
        !hasSeenTutorial(userId, def.id);
      if (shouldStart && !begin(def, focusedElement())) deferred.add(def.id);
      return () => {
        if (registry.current.get(def.id) === def)
          registry.current.delete(def.id);
        setRegistered([...registry.current.values()]);
        // Deferred so a Strict Mode remount, which registers the same id again, keeps its tip.
        queueMicrotask(() => {
          if (registry.current.has(def.id)) return;
          deferred.remove(def.id);
          if (activeRef.current?.def.id === def.id) setActive(null);
        });
      };
    },
    [userId, begin, setActive, deferred],
  );

  const controls = useMemo<TutorialControls>(
    () => ({
      registered,
      active,
      register,
      start(id, opts) {
        const def = registry.current.get(id);
        return def ? begin(def, opts?.returnFocus ?? focusedElement()) : false;
      },
      hasSeen(id) {
        return hasSeenTutorial(userId, id);
      },
      next() {
        const current = activeRef.current;
        if (!current) return;
        const index = findStep(current, 1);
        setActive(index === undefined ? null : { ...current, index });
      },
      back() {
        const current = activeRef.current;
        if (!current) return;
        const index = findStep(current, -1);
        if (index !== undefined) setActive({ ...current, index });
      },
      close() {
        setActive(null);
      },
    }),
    [registered, active, register, begin, setActive, userId],
  );

  return (
    <TutorialContext.Provider value={controls}>
      {children}
      <TutorialLayer
        tutorial={active}
        onNext={controls.next}
        onBack={controls.back}
        onClose={controls.close}
      />
    </TutorialContext.Provider>
  );
}

/** The controls, or null outside the signed-in shell (for example in isolated tests). */
export function useOptionalTutorials(): TutorialControls | null {
  return useContext(TutorialContext);
}

export function useTutorials(): TutorialControls {
  const controls = useContext(TutorialContext);
  if (!controls) throw new Error('useTutorials needs a TutorialProvider');
  return controls;
}

/** Registers a page or form tutorial while the calling component is mounted. */
export function useTutorial(
  def: Omit<TutorialDefinition, 'kind' | 'onContinue'> & {
    kind?: 'page' | 'form';
  },
): void {
  const register = useContext(TutorialContext)?.register;
  const { id, label } = def;
  const kind = def.kind ?? (id.startsWith('page:') ? 'page' : 'form');
  const stepsKey = JSON.stringify(def.steps);
  useEffect(() => {
    if (!register) return;
    const steps = JSON.parse(stepsKey) as TutorialStep[];
    return register({ id, label, kind, steps });
  }, [register, id, label, kind, stepsKey]);
}
