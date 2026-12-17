'use client';

import { XIcon } from 'lucide-react';
import { Popover as PopoverPrimitive } from 'radix-ui';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { CSSProperties, RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { isAnchorAvailable } from './tutorial-model';
import type { ActiveTutorial } from './tutorial-model';

// DESIGN.md Motion: overlays leave in 140 ms; keep the last step on screen until then.
const EXIT_MS = 160;
const CUTOUT_PADDING = 6;
// A control taller than this share of the window leaves no room above or below for the tip.
const TALL_TARGET_SHARE = 0.5;
const TIP_OFFSET = 12;
// The tip's w-80 width plus its offset, needed to sit beside a control.
const TIP_SIDE_ROOM = 320 + TIP_OFFSET;
// A typical tip's height plus its offset, needed below a control.
const TIP_BELOW_ROOM = 240;

/** Beside a tall control when there is room for it there (Radix flips right to left), otherwise below. */
function tipSide(box: Box): 'right' | 'bottom' {
  if (box.height <= window.innerHeight * TALL_TARGET_SHARE) return 'bottom';
  const room = Math.max(window.innerWidth - (box.left + box.width), box.left);
  return room >= TIP_SIDE_ROOM ? 'right' : 'bottom';
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

function measure(target: HTMLElement): Box {
  const rect = target.getBoundingClientRect();
  return {
    top: rect.top - CUTOUT_PADDING,
    left: rect.left - CUTOUT_PADDING,
    width: rect.width + CUTOUT_PADDING * 2,
    height: rect.height + CUTOUT_PADDING * 2,
  };
}

/** Follows the control's own corners (a pill stays a pill) around the 6 px gap. */
function outlineRadius(target: HTMLElement): number {
  const radius = Number.parseFloat(
    getComputedStyle(target).borderTopLeftRadius,
  );
  return (Number.isNaN(radius) ? 0 : radius) + CUTOUT_PADDING;
}

/** Measures the target on every render; scroll and resize trigger a re-render. */
function useTargetBox(target: HTMLElement | null): Box | null {
  const [, setFrame] = useState(0);
  useLayoutEffect(() => {
    if (!target) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setFrame((count) => count + 1));
    };
    // Centering splits the spare height above and below; when the half below can't hold a tip, the top goes under the header.
    const fitsWithTip =
      target.getBoundingClientRect().height + TIP_BELOW_ROOM * 2 <=
      window.innerHeight;
    target.scrollIntoView({
      block: fitsWithTip ? 'center' : 'start',
      inline: 'nearest',
    });
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    // Notices a control that is re-rendered as a new node without the layer re-rendering.
    const replaced = new MutationObserver(update);
    replaced.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      replaced.disconnect();
    };
  }, [target]);
  return target ? measure(target) : null;
}

/** The four blurred panels around the cut-out; inline geometry because it is measured. */
function panelStyles(box: Box): CSSProperties[] {
  const right = box.left + box.width;
  const bottom = box.top + box.height;
  return [
    { top: 0, left: 0, right: 0, height: Math.max(0, box.top) },
    { top: bottom, left: 0, right: 0, bottom: 0 },
    { top: box.top, left: 0, width: Math.max(0, box.left), height: box.height },
    { top: box.top, left: right, right: 0, height: box.height },
  ];
}

/** Keeps the last tutorial rendered briefly after it closes so it can fade out. */
function useLingering(tutorial: ActiveTutorial | null): ActiveTutorial | null {
  const [shown, setShown] = useState(tutorial);
  if (tutorial && tutorial !== shown) setShown(tutorial);
  useEffect(() => {
    if (tutorial) return;
    const timer = setTimeout(() => setShown(null), EXIT_MS);
    return () => clearTimeout(timer);
  }, [tutorial]);
  return shown;
}

export function TutorialLayer({
  tutorial,
  onNext,
  onBack,
  onClose,
}: {
  tutorial: ActiveTutorial | null;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const shown = useLingering(tutorial);
  const isOpen = tutorial !== null;
  const step = shown?.steps[shown.index];
  // The anchor was committed before the provider activated this step.
  const target = step
    ? isAnchorAvailable(step.target, shown?.returnFocus)
    : null;
  const box = useTargetBox(target);
  // A control can vanish mid-step (a permission refetch, a closing menu); skip to the next shown one or end.
  const isStepMissing =
    tutorial !== null && step !== undefined && target === null;
  useEffect(() => {
    if (isStepMissing) onNext();
  }, [isStepMissing, onNext]);
  const anchorRef = useMemo(() => ({ current: target }), [target]);
  const isOpenRef = useRef(isOpen);
  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const continuedRef = useRef<ActiveTutorial | null>(null);
  const pendingContinue = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (shown || !pendingContinue.current) return;
    const run = pendingContinue.current;
    pendingContinue.current = null;
    run();
  }, [shown]);
  const titleId = useId();
  const bodyId = useId();

  if (!shown || !step || !target || !box) return null;
  const state = isOpen ? 'open' : 'closed';
  const isLast = shown.index === shown.steps.length - 1;
  const side = tipSide(box);

  function continueAction() {
    // Lingering exit frames and double clicks must not run the action twice.
    if (!shown || continuedRef.current === shown) return;
    continuedRef.current = shown;
    onClose();
    // Runs once the overlay has left the page, so a print or a file dialog never captures it.
    pendingContinue.current = shown.def.onContinue ?? null;
  }

  function restoreFocus() {
    const returnFocus = shown?.returnFocus;
    if (returnFocus?.isConnected && returnFocus !== document.body)
      returnFocus.focus();
    else target?.focus();
  }

  return (
    <>
      {panelStyles(box).map((style, index) => (
        <div
          key={index}
          aria-hidden
          data-tutorial
          data-testid="tutorial-blur"
          data-state={state}
          style={{ ...style, pointerEvents: 'auto' }}
          className="fixed z-60 bg-background/50 backdrop-blur-xs duration-240 ease-(--ease-smooth) fill-mode-forwards data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-140 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        />
      ))}
      <div
        key={`outline-${shown.index}`}
        data-tutorial
        aria-hidden
        data-state={state}
        style={{ ...box, borderRadius: outlineRadius(target) }}
        className="pointer-events-none fixed z-60 outline-2 outline-foreground animate-tutorial-pulse data-[state=closed]:opacity-0"
      />
      <PopoverPrimitive.Root
        open={isOpen}
        modal
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <PopoverPrimitive.Anchor virtualRef={anchorRef} />
        <PopoverPrimitive.Portal>
          {/* Not keyed by step: remounting re-measures the scroll lock while it is on and widens the body margin. */}
          <PopoverPrimitive.Content
            data-slot="popover-content"
            data-tutorial
            side={side}
            align="start"
            sideOffset={TIP_OFFSET}
            collisionPadding={16}
            aria-labelledby={titleId}
            aria-describedby={bodyId}
            onInteractOutside={(event) => event.preventDefault()}
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              primaryRef.current?.focus();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!isOpenRef.current) restoreFocus();
            }}
            className="group z-70 w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover p-4 text-popover-foreground shadow-overlay outline-hidden data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
          >
            <div
              key={shown.index}
              data-tutorial
              className="animate-in fade-in-0 group-data-[side=bottom]:slide-in-from-top-1 group-data-[side=left]:slide-in-from-right-1 group-data-[side=right]:slide-in-from-left-1 group-data-[side=top]:slide-in-from-bottom-1"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground tabular-nums">
                  Step {shown.index + 1} of {shown.steps.length}
                </p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Close tutorial"
                  className="-mr-2 pointer-coarse:size-11"
                  onClick={onClose}
                >
                  <XIcon aria-hidden />
                </Button>
              </div>
              <h2
                id={titleId}
                className="mt-1 text-base font-medium text-balance"
              >
                {step.title}
              </h2>
              <p
                id={bodyId}
                className="mt-1 text-sm text-muted-foreground text-pretty"
              >
                {step.body}
              </p>
              <TipActions
                primaryRef={primaryRef}
                hasBack={shown.index > 0}
                isLast={isLast}
                isImmediate={
                  shown.def.kind === 'immediate' &&
                  shown.def.onContinue !== undefined
                }
                onBack={onBack}
                onNext={onNext}
                onClose={onClose}
                onContinue={continueAction}
              />
            </div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </>
  );
}

function TipActions({
  primaryRef,
  hasBack,
  isLast,
  isImmediate,
  onBack,
  onNext,
  onClose,
  onContinue,
}: {
  primaryRef: RefObject<HTMLButtonElement | null>;
  hasBack: boolean;
  isLast: boolean;
  isImmediate: boolean;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
  onContinue: () => void;
}) {
  const buttonClass = 'pointer-coarse:h-11';
  const isDecision = isLast && isImmediate;
  const primary = primaryAction({
    isDecision,
    isLast,
    onContinue,
    onClose,
    onNext,
  });
  return (
    <div className="mt-4 flex flex-wrap justify-end gap-2">
      {hasBack && (
        <Button
          variant="ghost"
          size="sm"
          className={buttonClass}
          onClick={onBack}
        >
          Back
        </Button>
      )}
      {isDecision && (
        <Button
          variant="secondary"
          size="sm"
          className={buttonClass}
          onClick={onClose}
        >
          Cancel
        </Button>
      )}
      <Button
        ref={primaryRef}
        size="sm"
        className={buttonClass}
        onClick={primary.onClick}
      >
        {primary.label}
      </Button>
    </div>
  );
}

function primaryAction({
  isDecision,
  isLast,
  onContinue,
  onClose,
  onNext,
}: {
  isDecision: boolean;
  isLast: boolean;
  onContinue: () => void;
  onClose: () => void;
  onNext: () => void;
}): { label: string; onClick: () => void } {
  if (isDecision) return { label: 'Continue', onClick: onContinue };
  if (isLast) return { label: 'Done', onClick: onClose };
  return { label: 'Next', onClick: onNext };
}
