'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { TutorialId } from './tutorial-memory';
import type { TutorialStep } from './tutorial-model';
import { useOptionalTutorials } from './tutorial-provider';

/**
 * Wraps an action that runs as soon as it is selected (a download, a print).
 * The first use shows its tutorial instead, and only Continue runs the action.
 * Given the click event, the tip points at the clicked control when the
 * action repeats on the page. With `isRepeated`, a replay from the Take a
 * tour menu only explains, since it can't tell which copy to run. With
 * `canContinueOnReplay` false, the menu explains an action that is currently unavailable. With
 * `isEnabled` false (the user can't take the action), nothing registers and
 * the handler runs as is. With `isListed` false, the Take a tour menu leaves it out.
 */
export function useGuardedAction(
  def: {
    id: TutorialId;
    label: string;
    steps: TutorialStep[];
    isRepeated?: boolean;
    isEnabled?: boolean;
    isListed?: boolean;
    canContinueOnReplay?: boolean;
  },
  handler: () => void,
): (event?: { currentTarget: EventTarget | null }) => boolean {
  const tutorials = useOptionalTutorials();
  const register = tutorials?.register;
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  const {
    id,
    label,
    isRepeated,
    isEnabled = true,
    isListed,
    canContinueOnReplay = true,
  } = def;
  const stepsKey = JSON.stringify(def.steps);
  useEffect(() => {
    if (!register || !isEnabled) return;
    return register({
      id,
      label,
      kind: 'immediate',
      steps: JSON.parse(stepsKey) as TutorialStep[],
      isPreview: !canContinueOnReplay,
      onContinue:
        !isRepeated && canContinueOnReplay
          ? () => handlerRef.current()
          : undefined,
      isListed,
    });
  }, [
    register,
    id,
    label,
    stepsKey,
    isRepeated,
    isEnabled,
    isListed,
    canContinueOnReplay,
  ]);

  /** Returns true when the tutorial showed instead of the action. */
  return useCallback(
    (event?: { currentTarget: EventTarget | null }) => {
      const origin = event?.currentTarget;
      const isGuarded =
        tutorials !== null &&
        isEnabled &&
        !tutorials.hasSeen(id) &&
        tutorials.start(id, {
          returnFocus: origin instanceof HTMLElement ? origin : undefined,
          onContinue: () => handlerRef.current(),
        });
      if (!isGuarded) handlerRef.current();
      return isGuarded;
    },
    [tutorials, id, isEnabled],
  );
}
