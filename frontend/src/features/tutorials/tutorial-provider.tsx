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
import { hasSeenTutorial, markTutorialSeen } from './tutorial-memory';
import type { TutorialId } from './tutorial-memory';

export interface TutorialStep {
  /** Matches `data-tour="<target>"` on the control the step points at. */
  target: string;
  title: string;
  body: string;
}

export type TutorialKind = 'page' | 'form' | 'immediate';

export interface TutorialDefinition {
  id: TutorialId;
  /** Menu text in Take a tour: "This page" for pages, the action name otherwise. */
  label: string;
  steps: TutorialStep[];
  kind: TutorialKind;
  onContinue?: () => void;
}

export interface ActiveTutorial {
  def: TutorialDefinition;
  steps: TutorialStep[];
  index: number;
  returnFocus: HTMLElement | null;
}

export interface TutorialControls {
  registered: TutorialDefinition[];
  active: ActiveTutorial | null;
  start(id: TutorialId, opts?: { returnFocus?: HTMLElement | null }): void;
  next(): void;
  back(): void;
  close(): void;
  register(def: TutorialDefinition): () => void;
}

const TutorialContext = createContext<TutorialControls | null>(null);

export function isAnchorAvailable(target: string): HTMLElement | null {
  const anchors = document.querySelectorAll<HTMLElement>('[data-tour]');
  for (const anchor of anchors) {
    if (anchor.dataset.tour === target && anchor.getClientRects().length > 0)
      return anchor;
  }
  return null;
}

function focusedElement(): HTMLElement | null {
  return document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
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
      if (steps.length === 0) return;
      markTutorialSeen(userId, def.id);
      setActive({ def, steps, index: 0, returnFocus });
    },
    [userId, setActive],
  );

  const register = useCallback(
    (def: TutorialDefinition) => {
      registry.current.set(def.id, def);
      setRegistered([...registry.current.values()]);
      const shouldStart =
        def.kind !== 'immediate' &&
        canReplace(activeRef.current, def) &&
        !hasSeenTutorial(userId, def.id);
      if (shouldStart) begin(def, focusedElement());
      return () => {
        if (registry.current.get(def.id) === def)
          registry.current.delete(def.id);
        setRegistered([...registry.current.values()]);
        // Deferred so a Strict Mode remount, which registers the same id again, keeps its tip.
        queueMicrotask(() => {
          const current = activeRef.current;
          if (current?.def.id === def.id && !registry.current.has(def.id))
            setActive(null);
        });
      };
    },
    [userId, begin, setActive],
  );

  const controls = useMemo<TutorialControls>(
    () => ({
      registered,
      active,
      register,
      start(id, opts) {
        const def = registry.current.get(id);
        if (def) begin(def, opts?.returnFocus ?? focusedElement());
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
    [registered, active, register, begin, setActive],
  );

  return (
    <TutorialContext.Provider value={controls}>
      {children}
    </TutorialContext.Provider>
  );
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
