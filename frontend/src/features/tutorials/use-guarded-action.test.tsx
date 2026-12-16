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

const ROW_DOWNLOAD = {
  ...DOWNLOAD,
  steps: [...DOWNLOAD.steps],
  isRepeated: true,
};

function RowDownload({
  name,
  onDownload,
}: {
  name: string;
  onDownload: () => void;
}) {
  const download = useGuardedAction(ROW_DOWNLOAD, onDownload);
  return (
    <button data-tour="download" onClick={download}>
      Download {name}
    </button>
  );
}

function renderRows(rows: string[], onDownload: (name: string) => void) {
  const ui = (names: string[]) => (
    <TutorialProvider userId={userId}>
      {names.map((name) => (
        <RowDownload
          key={name}
          name={name}
          onDownload={() => onDownload(name)}
        />
      ))}
    </TutorialProvider>
  );
  const view = render(ui(rows));
  return { rerender: (names: string[]) => view.rerender(ui(names)) };
}

describe('useGuardedAction repeated on the page', () => {
  it('points the tip at the clicked copy', async () => {
    const user = userEvent.setup();
    renderRows(['A', 'B'], vi.fn());
    const second = screen.getByRole('button', { name: 'Download B' });
    // An own property, since spying on the element would reuse the prototype's spy.
    Object.defineProperty(second, 'getBoundingClientRect', {
      value: () => new DOMRect(400, 500, 80, 30),
    });

    await user.click(second);

    await screen.findByRole('dialog', { name: 'Download the PDF' });
    const outline = document.querySelector<HTMLElement>(
      '.animate-tutorial-pulse',
    );
    expect(outline?.style.top).toBe('494px');
  });

  it('runs the clicked copy’s action on Continue', async () => {
    const user = userEvent.setup();
    const onDownload = vi.fn();
    renderRows(['A', 'B'], onDownload);

    await user.click(screen.getByRole('button', { name: 'Download A' }));
    await user.click(await screen.findByRole('button', { name: 'Continue' }));

    await waitFor(() => expect(onDownload).toHaveBeenCalledWith('A'));
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it('keeps guarding after the last registered copy leaves', async () => {
    const user = userEvent.setup();
    const onDownload = vi.fn();
    const { rerender } = renderRows(['A', 'B'], onDownload);
    rerender(['A']);

    await user.click(screen.getByRole('button', { name: 'Download A' }));

    expect(
      await screen.findByRole('dialog', { name: 'Download the PDF' }),
    ).toBeInTheDocument();
    expect(onDownload).not.toHaveBeenCalled();
  });
});
