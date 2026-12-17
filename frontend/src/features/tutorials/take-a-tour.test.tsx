// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupRadixDom } from '@/test/radix';
import { TakeATourButton, TutorialReplayLink } from './take-a-tour';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import type { TutorialId } from './tutorial-memory';
import { TutorialProvider, useTutorial } from './tutorial-provider';
import { useGuardedAction } from './use-guarded-action';

setupRadixDom();
setupTutorialLayout();

let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `tour-user-${userCount}`;
  for (const id of [
    'page:demo',
    'action:demo.create',
    'action:demo.download',
  ] as TutorialId[])
    markTutorialSeen(userId, id);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function DemoPage() {
  useTutorial({
    id: 'page:demo',
    label: 'This page',
    steps: [{ target: 'list', title: 'Open the list', body: 'Every record.' }],
  });
  return <button data-tour="list">List</button>;
}

function DemoForm() {
  useTutorial({
    id: 'action:demo.create',
    label: 'New demo',
    steps: [{ target: 'plate', title: 'Enter the plate', body: 'As printed.' }],
  });
  return (
    <>
      <input aria-label="Plate number" data-tour="plate" />
      <TutorialReplayLink id="action:demo.create" />
    </>
  );
}

function DemoDownload({ onDownload }: { onDownload: () => void }) {
  const download = useGuardedAction(
    {
      id: 'action:demo.download',
      label: 'Download PDF',
      steps: [
        { target: 'download', title: 'Download the PDF', body: 'A copy.' },
      ],
    },
    onDownload,
  );
  return (
    <button data-tour="download" onClick={download}>
      Download PDF
    </button>
  );
}

function renderShell(ui: React.ReactNode) {
  return render(
    <TutorialProvider userId={userId}>
      <TakeATourButton />
      {ui}
    </TutorialProvider>,
  );
}

const takeATour = () => screen.getByRole('button', { name: 'Take a tour' });

describe('Take a tour', () => {
  it('is hidden when the screen has no tutorial', () => {
    renderShell(null);

    expect(screen.queryByRole('button', { name: 'Take a tour' })).toBeNull();
  });

  it('replays the page tutorial and returns focus to the button', async () => {
    const user = userEvent.setup();
    renderShell(<DemoPage />);

    await user.click(takeATour());
    expect(
      screen.getByRole('dialog', { name: 'Open the list' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() => expect(takeATour()).toHaveFocus());
  });

  it('replays the open form instead of the page', async () => {
    const user = userEvent.setup();
    renderShell(
      <>
        <DemoPage />
        <DemoForm />
      </>,
    );

    // The first match is the header button; the form carries its own link.
    await user.click(screen.getAllByRole('button', { name: 'Take a tour' })[0]);

    expect(
      screen.getByRole('dialog', { name: 'Enter the plate' }),
    ).toBeInTheDocument();
  });

  it('offers the page and each immediate action in a menu', async () => {
    const user = userEvent.setup();
    const onDownload = vi.fn();
    renderShell(
      <>
        <DemoPage />
        <DemoDownload onDownload={onDownload} />
      </>,
    );

    await user.click(takeATour());
    expect(
      screen.getByRole('menuitem', { name: 'This page' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Download PDF' }));

    expect(
      await screen.findByRole('dialog', { name: 'Download the PDF' }),
    ).toBeInTheDocument();
    expect(onDownload).not.toHaveBeenCalled();
  });

  it('replays a form from the link in its header, keeping typed values', async () => {
    const user = userEvent.setup();
    renderShell(<DemoForm />);
    await user.type(screen.getByLabelText('Plate number'), 'ABC 1234');

    await user.click(screen.getAllByRole('button', { name: 'Take a tour' })[1]);
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Enter the plate' }),
      ).toBeNull(),
    );
    expect(screen.getByLabelText('Plate number')).toHaveValue('ABC 1234');
  });
});
