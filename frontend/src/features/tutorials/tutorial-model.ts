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
  /** An explanation of an unavailable action does not consume its first-use tutorial. */
  isPreview?: boolean;
  /** False keeps an action on every page (Sign out) out of the Take a tour menu. */
  isListed?: boolean;
}

/** What a page, form, or confirmation registers; its kind follows from the id. */
export type TutorialRegistration = Pick<
  TutorialDefinition,
  'id' | 'label' | 'steps'
>;

export interface ActiveTutorial {
  def: TutorialDefinition;
  steps: TutorialStep[];
  index: number;
  returnFocus: HTMLElement | null;
}

/** The shown `data-tour` anchor, preferring `preferred` (the control that started it) among repeats. */
export function isAnchorAvailable(
  target: string,
  preferred?: HTMLElement | null,
): HTMLElement | null {
  if (preferred?.dataset.tour === target && preferred.getClientRects().length)
    return preferred;
  const anchors = document.querySelectorAll<HTMLElement>('[data-tour]');
  for (const anchor of anchors) {
    if (anchor.dataset.tour === target && anchor.getClientRects().length > 0)
      return anchor;
  }
  return null;
}
