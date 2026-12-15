// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton, TutorialReplayLink } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { hasSeenTutorial, markTutorialSeen } from './tutorial-memory';
import { TutorialProvider, useTutorial } from './tutorial-provider';
import { useGuardedAction } from './use-guarded-action';

setupRadixDom();
setupTutorialLayout();

let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `workflow-user-${userCount}`;
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderWithTutorials(ui: React.ReactNode) {
  return render(<TutorialProvider userId={userId}>{ui}</TutorialProvider>);
}

const waitForNoTip = (name: string) =>
  waitFor(() => expect(screen.queryByRole('dialog', { name })).toBeNull());

function VehicleForm({ onSubmit }: { onSubmit: () => void }) {
  useTutorial({
    id: 'action:demo.create',
    label: 'New demo vehicle',
    steps: [
      { target: 'plate', title: 'Enter the plate', body: 'As printed.' },
      { target: 'save', title: 'Save the vehicle', body: 'Adds it.' },
    ],
  });
  return (
    <Dialog open>
      <DialogContent>
        <DialogTitle>New demo vehicle</DialogTitle>
        <DialogDescription>Add a vehicle.</DialogDescription>
        <TutorialReplayLink id="action:demo.create" />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <input aria-label="Plate number" data-tour="plate" />
          <button type="submit" data-tour="save">
            Save vehicle
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function VoidConfirmation({ onConfirm }: { onConfirm: () => void }) {
  useTutorial({
    id: 'action:demo.void',
    label: 'Void period',
    steps: [
      { target: 'void', title: 'Void the period', body: 'It stays listed.' },
    ],
  });
  return (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogTitle>Void this period?</AlertDialogTitle>
        <AlertDialogDescription>
          It stays in the history.
        </AlertDialogDescription>
        <AlertDialogCancel>Keep period</AlertDialogCancel>
        <AlertDialogAction data-tour="void" onClick={onConfirm}>
          Void period
        </AlertDialogAction>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DemoPageWithPrint({ onPrint }: { onPrint: () => void }) {
  useTutorial({
    id: 'page:demo',
    label: 'This page',
    steps: [{ target: 'list', title: 'Open the list', body: 'Every record.' }],
  });
  const print = useGuardedAction(
    {
      id: 'action:demo.print',
      label: 'Print job order',
      steps: [
        {
          target: 'print',
          title: 'Print the job order',
          body: 'Opens the print view.',
        },
      ],
    },
    onPrint,
  );
  return (
    <>
      <button data-tour="list">List</button>
      <button data-tour="print" onClick={print}>
        Print
      </button>
    </>
  );
}

describe('tutorial workflows', () => {
  it('keeps form values and submits only from the form', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    markTutorialSeen(userId, 'action:demo.create');
    renderWithTutorials(<VehicleForm onSubmit={onSubmit} />);
    await user.type(screen.getByLabelText('Plate number'), 'ABC 1234');

    await user.click(screen.getByRole('button', { name: 'Take a tour' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
    await waitForNoTip('Enter the plate');
    await user.click(screen.getByRole('button', { name: 'Take a tour' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitForNoTip('Save the vehicle');

    expect(
      screen.getByRole('dialog', { name: 'New demo vehicle' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Plate number')).toHaveValue('ABC 1234');
    expect(onSubmit).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save vehicle' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('keeps a confirmation open and confirms only from its own button', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderWithTutorials(<VoidConfirmation onConfirm={onConfirm} />);

    expect(
      await screen.findByRole('dialog', { name: 'Void the period' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitForNoTip('Void the period');

    expect(
      screen.getByRole('alertdialog', { name: 'Void this period?' }),
    ).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Void period' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('runs an immediate action replayed from the header only on Continue', async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    markTutorialSeen(userId, 'page:demo');
    markTutorialSeen(userId, 'action:demo.print');
    renderWithTutorials(
      <>
        <TakeATourButton />
        <DemoPageWithPrint onPrint={onPrint} />
      </>,
    );

    await user.click(screen.getByRole('button', { name: 'Take a tour' }));
    await user.click(screen.getByRole('menuitem', { name: 'Print job order' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitForNoTip('Print the job order');
    expect(onPrint).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Take a tour' }));
    await user.click(screen.getByRole('menuitem', { name: 'Print job order' }));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(onPrint).toHaveBeenCalledTimes(1));
  });

  it('keeps page and action histories separate', () => {
    renderWithTutorials(<DemoPageWithPrint onPrint={vi.fn()} />);

    expect(hasSeenTutorial(userId, 'page:demo')).toBe(true);
    expect(hasSeenTutorial(userId, 'action:demo.print')).toBe(false);
    expect(hasSeenTutorial(userId, 'action:demo.create')).toBe(false);
  });
});
