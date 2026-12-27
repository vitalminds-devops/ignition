// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { setupRadixDom } from '@/test/radix';
import { setAnchorRect, setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import {
  TutorialProvider,
  useTutorial,
  useTutorials,
} from './tutorial-provider';
import type { TutorialStep } from './tutorial-model';

setupRadixDom();
setupTutorialLayout();

let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `layer-user-${userCount}`;
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const steps: TutorialStep[] = [
  { target: 'one', title: 'Open the list', body: 'Shows every record.' },
  { target: 'two', title: 'Filter the list', body: 'Narrows the records.' },
];

function DemoPage() {
  useTutorial({ id: 'page:demo', label: 'This page', steps });
  return (
    <>
      <button data-tour="one">One</button>
      <button data-tour="two">Two</button>
    </>
  );
}

function DemoForm() {
  useTutorial({ id: 'action:demo.create', label: 'New demo', steps });
  return (
    <>
      <input aria-label="Plate number" data-tour="one" />
      <button data-tour="two" type="button">
        Save
      </button>
    </>
  );
}

function ReplayButton() {
  const { start } = useTutorials();
  return (
    <button
      onClick={(event) =>
        start('page:demo', { returnFocus: event.currentTarget })
      }
    >
      Take a tour
    </button>
  );
}

function renderWithTutorials(ui: React.ReactNode) {
  return render(<TutorialProvider userId={userId}>{ui}</TutorialProvider>);
}

const tip = (name: string) => screen.getByRole('dialog', { name });

function PageLosingFirstControl() {
  const [hasFirst, setHasFirst] = useState(true);
  useTutorial({ id: 'page:demo', label: 'This page', steps });
  return (
    <>
      {hasFirst && <button data-tour="one">One</button>}
      <button data-tour="two">Two</button>
      <button onClick={() => setHasFirst(false)}>Remove first</button>
    </>
  );
}

/** The body rules the scroll lock injects while a tip is open. */
function scrollLockRules(): string {
  return [...document.querySelectorAll('style')]
    .map(({ textContent }) => textContent ?? '')
    .filter((css) => css.includes('body[data-scroll-locked]'))
    .join('');
}

describe('tutorial layer', () => {
  it('keeps the page from shifting when moving between steps', async () => {
    const scrollbar = 15;
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(
      window.innerWidth - scrollbar,
    );
    const user = userEvent.setup();
    renderWithTutorials(<DemoPage />);
    await waitFor(() => expect(scrollLockRules()).not.toBe(''));
    const firstStep = scrollLockRules();
    expect(firstStep).toContain(`margin-right: ${scrollbar}px`);

    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(tip('Filter the list')).toBeInTheDocument();
    expect(scrollLockRules()).toBe(firstStep);
  });

  it('moves on when the current step loses its control', async () => {
    renderWithTutorials(<PageLosingFirstControl />);
    expect(tip('Open the list')).toBeInTheDocument();

    act(() =>
      screen
        .getByRole('button', { name: 'Remove first', hidden: true })
        .click(),
    );

    expect(
      await screen.findByRole('dialog', { name: 'Filter the list' }),
    ).toBeInTheDocument();
  });

  it('shows the step as a labelled dialog and focuses it', async () => {
    renderWithTutorials(<DemoPage />);

    const dialog = tip('Open the list');
    expect(dialog).toHaveTextContent('Step 1 of 2');
    expect(dialog).toHaveTextContent('Shows every record.');
    expect(
      screen.getByRole('button', { name: 'Close tutorial' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    await waitFor(() =>
      expect(dialog).toContainElement(document.activeElement as HTMLElement),
    );
  });

  it('moves with Next and Back and closes with Done', async () => {
    const user = userEvent.setup();
    renderWithTutorials(<DemoPage />);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(tip('Filter the list')).toHaveTextContent('Step 2 of 2');
    expect(screen.getByRole('button', { name: 'Done' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(tip('Open the list')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Filter the list' }),
      ).toBeNull(),
    );
  });

  it('closes only the tip on Esc or a blur click inside a form dialog', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    markTutorialSeen(userId, 'action:demo.create');
    renderWithTutorials(
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogTitle>New demo</DialogTitle>
          <DialogDescription>Add a demo record.</DialogDescription>
          <DemoForm />
          <ReplayFormButton />
        </DialogContent>
      </Dialog>,
    );
    await user.type(screen.getByLabelText('Plate number'), 'ABC 1234');
    await user.click(screen.getByRole('button', { name: 'Replay form' }));

    await user.click(screen.getAllByTestId('tutorial-blur')[0]);
    expect(tip('Open the list')).toBeInTheDocument();
    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Open the list' }),
      ).toBeNull(),
    );
    expect(
      screen.getByRole('dialog', { name: 'New demo' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Plate number')).toHaveValue('ABC 1234');
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('returns focus to Take a tour when the tip closes', async () => {
    const user = userEvent.setup();
    markTutorialSeen(userId, 'page:demo');
    renderWithTutorials(
      <>
        <DemoPage />
        <ReplayButton />
      </>,
    );

    await user.click(screen.getByRole('button', { name: 'Take a tour' }));
    await user.click(screen.getByRole('button', { name: 'Close tutorial' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Take a tour' })).toHaveFocus(),
    );
  });

  it('follows the control when the page scrolls', async () => {
    renderWithTutorials(<DemoPage />);
    const topPanel = screen.getAllByTestId('tutorial-blur')[0];
    expect(topPanel).toHaveStyle({ height: '114px' });

    setAnchorRect('one', { x: 100, y: 300, width: 160, height: 36 });
    fireEvent.scroll(window);

    await waitFor(() => expect(topPanel).toHaveStyle({ height: '294px' }));
  });

  it('follows a control that moves without a scroll or resize', async () => {
    // A sheet still sliding up: the form starts low, then settles with no event (#344).
    setAnchorRect('one', { x: 16, y: 501, width: 992, height: 528 });
    renderWithTutorials(<DemoPage />);
    await waitFor(() =>
      expect(tip('Open the list')).toHaveAttribute('data-side', 'top'),
    );
    // Let the re-render from opening pass, so only the move itself can update the layer.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

    setAnchorRect('one', { x: 16, y: 120, width: 992, height: 528 });

    await waitFor(() =>
      expect(screen.getAllByTestId('tutorial-blur')[0]).toHaveStyle({
        height: '114px',
      }),
    );
    expect(tip('Open the list')).toHaveAttribute('data-align', 'center');
  });

  it('places the tip beside a control too tall to fit it above or below', async () => {
    // A long sidebar on a laptop-height window (768 px in jsdom).
    setAnchorRect('one', { x: 8, y: 72, width: 240, height: 562 });
    renderWithTutorials(<DemoPage />);

    await waitFor(() =>
      expect(tip('Open the list')).toHaveAttribute('data-side', 'right'),
    );
  });

  it('pins the tip inside the viewport when no side of the control has room', async () => {
    setAnchorRect('one', { x: 0, y: 150, width: 1024, height: 400 });
    renderWithTutorials(<DemoPage />);

    await waitFor(() =>
      expect(tip('Open the list')).toHaveAttribute('data-align', 'center'),
    );
  });

  it('returns to the main content after an automatic tour of a non-focusable card', async () => {
    const user = userEvent.setup();
    renderWithTutorials(
      <main id="main-content" tabIndex={-1}>
        <CardTour />
      </main>,
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus());
  });

  it('scrolls a control to the top when it and its tip cannot both fit', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    // Centered in 768 px, a 334 px card leaves about 217 px below, short of a tip.
    setAnchorRect('one', { x: 0, y: 150, width: 1024, height: 334 });
    renderWithTutorials(<DemoPage />);

    expect(scroll).toHaveBeenCalledWith(
      expect.objectContaining({ block: 'start' }),
    );
  });

  it('centers a control that fits with its tip', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    renderWithTutorials(<DemoPage />);

    expect(scroll).toHaveBeenCalledWith(
      expect.objectContaining({ block: 'center' }),
    );
  });

  it('keeps the tip below a control of normal height', async () => {
    renderWithTutorials(<DemoPage />);

    await waitFor(() =>
      expect(tip('Open the list')).toHaveAttribute('data-side', 'bottom'),
    );
  });
});

function CardTour() {
  useTutorial({ id: 'page:demo', label: 'This page', steps });
  return <section data-tour="one">Overview</section>;
}

function ReplayFormButton() {
  const { start } = useTutorials();
  return (
    <button type="button" onClick={() => start('action:demo.create')}>
      Replay form
    </button>
  );
}
