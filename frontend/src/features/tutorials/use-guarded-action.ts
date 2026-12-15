'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { TutorialId } from './tutorial-memory';
import type { TutorialStep } from './tutorial-model';
import { useOptionalTutorials } from './tutorial-provider';

/**
 * Wraps an action that runs as soon as it is selected (a download, a print).
 * The first use shows its tutorial instead, and only Continue runs the action.
 */
export function useGuardedAction(
  def: { id: TutorialId; label: string; steps: TutorialStep[] },
  handler: () => void,
): () => void {
  const tutorials = useOptionalTutorials();
  const register = tutorials?.register;
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  const { id, label } = def;
  const stepsKey = JSON.stringify(def.steps);
  useEffect(() => {
    if (!register) return;
    return register({
      id,
      label,
      kind: 'immediate',
      steps: JSON.parse(stepsKey) as TutorialStep[],
      onContinue: () => handlerRef.current(),
    });
  }, [register, id, label, stepsKey]);

  return useCallback(() => {
    if (tutorials && !tutorials.hasSeen(id) && tutorials.start(id)) return;
    handlerRef.current();
  }, [tutorials, id]);
}
