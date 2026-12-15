// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupRadixDom } from '@/test/radix';
import { setupTutorialLayout } from './test-utils';
import { markTutorialSeen } from './tutorial-memory';
import { TutorialProvider, useTutorials } from './tutorial-provider';
import { useGuardedAction } from './use-guarded-action';

setupRadixDom();
setupTutorialLayout();

let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `guard-user-${userCount}`;
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const DOWNLOAD = {
  id: 'action:demo.download',
  label: 'Download PDF',
  steps: [
    {
      target: 'download',
      title: 'Download the PDF',
      body: 'Saves a copy of this job order.',
    },
  ],
} as const;

function DownloadButton({ onDownload }: { onDownload: () => void }) {
  const download = useGuardedAction(
    { ...DOWNLOAD, steps: [...DOWNLOAD.steps] },
    onDownload,
  );
  const { start } = useTutorials();
  return (
    <>
      <button data-tour="download" onClick={download}>
        Download PDF
      </button>
      <button onClick={() => start(DOWNLOAD.id)}>Replay download</button>
    </>
  );
}

function renderDownload() {
  const onDownload = vi.fn();
  render(
    <TutorialProvider userId={userId}>
      <DownloadButton onDownload={onDownload} />
    </TutorialProvider>,
  );
  return onDownload;
}

const tipGone = () =>
  waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: 'Download the PDF' }),
    ).toBeNull(),
  );

describe('useGuardedAction', () => {
  it('explains the action on first use without running it', async () => {
    const user = userEvent.setup();
    const onDownload = renderDownload();

    await user.click(screen.getByRole('button', { name: 'Download PDF' }));

    expect(
      screen.getByRole('dialog', { name: 'Download the PDF' }),
    ).toHaveTextContent('Saves a copy of this job order.');
    expect(onDownload).not.toHaveBeenCalled();
  });

  it('never runs the action on Cancel', async () => {
    const user = userEvent.setup();
    const onDownload = renderDownload();

    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await tipGone();

    expect(onDownload).not.toHaveBeenCalled();
  });

  it('runs the action once on Continue, even when double-clicked', async () => {
    const user = userEvent.setup();
    const onDownload = renderDownload();

    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    await user.dblClick(screen.getByRole('button', { name: 'Continue' }));
    await tipGone();

    await waitFor(() => expect(onDownload).toHaveBeenCalledTimes(1));
  });

  it('runs the action only after the tutorial has left the page', async () => {
    const user = userEvent.setup();
    const overlayAtRun: number[] = [];
    render(
      <TutorialProvider userId={userId}>
        <DownloadButton
          onDownload={() =>
            overlayAtRun.push(
              document.querySelectorAll('[data-tutorial]').length,
            )
          }
        />
      </TutorialProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(overlayAtRun).toEqual([0]));
  });

  it('runs directly once the tutorial has been seen', async () => {
    const user = userEvent.setup();
    const onDownload = renderDownload();

    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await tipGone();
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));

    expect(onDownload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('runs on replay only through Continue', async () => {
    const user = userEvent.setup();
    markTutorialSeen(userId, DOWNLOAD.id);
    const onDownload = renderDownload();

    await user.click(screen.getByRole('button', { name: 'Replay download' }));
    await user.click(screen.getByRole('button', { name: 'Close tutorial' }));
    await tipGone();
    expect(onDownload).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Replay download' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(onDownload).toHaveBeenCalledTimes(1));
  });
});
