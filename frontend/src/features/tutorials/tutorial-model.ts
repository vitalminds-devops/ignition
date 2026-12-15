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

export function isAnchorAvailable(target: string): HTMLElement | null {
  const anchors = document.querySelectorAll<HTMLElement>('[data-tour]');
  for (const anchor of anchors) {
    if (anchor.dataset.tour === target && anchor.getClientRects().length > 0)
      return anchor;
  }
  return null;
}
