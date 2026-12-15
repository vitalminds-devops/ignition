// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setupRadixDom } from '@/test/radix';
import { setupTutorialLayout } from './test-utils';
import { hasSeenTutorial, markTutorialSeen } from './tutorial-memory';
import type { TutorialId } from './tutorial-memory';
import {
  TutorialProvider,
  useTutorial,
  useTutorials,
} from './tutorial-provider';
import type { TutorialStep } from './tutorial-model';

setupRadixDom();
setupTutorialLayout();
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const steps: TutorialStep[] = [
  { target: 'one', title: 'Open the list', body: 'First.' },
  { target: 'two', title: 'Filter the list', body: 'Second.' },
  { target: 'three', title: 'Add a record', body: 'Third.' },
];

function Probe() {
  const { active, next, close, start } = useTutorials();
  return (
    <>
      <output aria-label="active">
        {active
          ? `${active.def.id}#${active.index}/${active.steps.length}`
          : 'none'}
      </output>
      <button onClick={next}>Probe next</button>
      <button onClick={close}>Probe close</button>
      <button onClick={() => start('page:demo')}>Probe replay</button>
    </>
  );
}

const press = (name: string) =>
  act(() => screen.getByRole('button', { name, hidden: true }).click());

function Anchors({ hide = [] }: { hide?: string[] }) {
  return (
    <>
      {['one', 'two', 'three']
        .filter((name) => !hide.includes(name))
        .map((name) => (
          <button key={name} data-tour={name}>
            {name}
          </button>
        ))}
    </>
  );
}

function DemoPage({
  id = 'page:demo',
  hide,
}: {
  id?: TutorialId;
  hide?: string[];
}) {
  useTutorial({ id, label: 'This page', steps });
  return <Anchors hide={hide} />;
}

function DemoForm() {
  useTutorial({ id: 'action:demo.create', label: 'New demo', steps });
  return <Anchors />;
}

// The visit-level memory outlives a test, so each test signs in as a new account.
let userCount = 0;
let userId = '';
beforeEach(() => {
  userCount += 1;
  userId = `provider-user-${userCount}`;
});

function renderInProvider(ui: React.ReactNode) {
  return render(
    <TutorialProvider userId={userId}>
      <Probe />
      {ui}
    </TutorialProvider>,
  );
}

// The modal tip hides the page from assistive tech, so the probe is found with hidden.
const active = () =>
  screen.getByRole('status', { name: 'active', hidden: true });

describe('tutorial provider', () => {
  it('starts an unseen page tutorial on mount and marks it shown', () => {
    renderInProvider(<DemoPage />);

    expect(active()).toHaveTextContent('page:demo#0/3');
    expect(hasSeenTutorial(userId, 'page:demo')).toBe(true);
  });

  it('does not start a tutorial the account has seen', () => {
    markTutorialSeen(userId, 'page:demo');
    renderInProvider(<DemoPage />);

    expect(active()).toHaveTextContent('none');
  });

  it('replays from the first step', () => {
    renderInProvider(<DemoPage />);
    press('Probe next');
    press('Probe close');
    press('Probe replay');

    expect(active()).toHaveTextContent('page:demo#0/3');
  });

  it('lets an action tutorial replace the page tutorial', () => {
    function Screen() {
      const [isOpen, setIsOpen] = useState(false);
      return (
        <>
          <DemoPage />
          <button onClick={() => setIsOpen(true)}>Open form</button>
          {isOpen && <DemoForm />}
        </>
      );
    }
    renderInProvider(<Screen />);
    act(() =>
      screen.getByRole('button', { name: 'Open form', hidden: true }).click(),
    );

    expect(active()).toHaveTextContent('action:demo.create#0/3');
  });

  it('never lets a page tutorial replace an action tutorial', () => {
    function Screen() {
      const [hasPage, setHasPage] = useState(false);
      return (
        <>
          <DemoForm />
          <button onClick={() => setHasPage(true)}>Show page</button>
          {hasPage && <DemoPage />}
        </>
      );
    }
    renderInProvider(<Screen />);
    act(() =>
      screen.getByRole('button', { name: 'Show page', hidden: true }).click(),
    );

    expect(active()).toHaveTextContent('action:demo.create#0/3');
  });

  it('skips steps whose control is not shown', () => {
    renderInProvider(<DemoPage hide={['two']} />);

    expect(active()).toHaveTextContent('page:demo#0/2');
  });

  it('does not start or remember a tutorial with no controls shown', () => {
    renderInProvider(<DemoPage hide={['one', 'two', 'three']} />);

    expect(active()).toHaveTextContent('none');
    expect(hasSeenTutorial(userId, 'page:demo')).toBe(false);
  });

  it('starts an unseen tutorial once its controls appear', async () => {
    function Screen() {
      const [hide, setHide] = useState(['one', 'two', 'three']);
      return (
        <>
          <DemoPage hide={hide} />
          <button onClick={() => setHide([])}>Load</button>
        </>
      );
    }
    renderInProvider(<Screen />);
    act(() => screen.getByRole('button', { name: 'Load' }).click());

    await waitFor(() => expect(active()).toHaveTextContent('page:demo#0/3'));
  });

  it('waits for an open dialog to close before a late page tutorial starts', async () => {
    function Screen() {
      const [hide, setHide] = useState(['one', 'two', 'three']);
      const [isDialogOpen, setIsDialogOpen] = useState(true);
      return (
        <>
          <DemoPage hide={hide} />
          {isDialogOpen && (
            <div role="dialog" data-state="open" aria-label="Edit demo">
              <button onClick={() => setIsDialogOpen(false)}>
                Close dialog
              </button>
            </div>
          )}
          <button onClick={() => setHide([])}>Load</button>
        </>
      );
    }
    renderInProvider(<Screen />);
    act(() => screen.getByRole('button', { name: 'Load' }).click());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(active()).toHaveTextContent('none');

    act(() => screen.getByRole('button', { name: 'Close dialog' }).click());

    await waitFor(() => expect(active()).toHaveTextContent('page:demo#0/3'));
  });

  it('ends when the remaining controls disappear', () => {
    function Screen() {
      const [hide, setHide] = useState<string[]>([]);
      return (
        <>
          <DemoPage hide={hide} />
          <button onClick={() => setHide(['two', 'three'])}>Hide</button>
        </>
      );
    }
    renderInProvider(<Screen />);
    act(() =>
      screen.getByRole('button', { name: 'Hide', hidden: true }).click(),
    );
    press('Probe next');

    expect(active()).toHaveTextContent('none');
  });

  it('closes an action tutorial when its form closes without restarting the page', async () => {
    function Screen() {
      const [isOpen, setIsOpen] = useState(true);
      return (
        <>
          <DemoPage />
          {isOpen && <DemoForm />}
          <button onClick={() => setIsOpen(false)}>Close form</button>
        </>
      );
    }
    renderInProvider(<Screen />);
    await act(async () =>
      screen.getByRole('button', { name: 'Close form', hidden: true }).click(),
    );

    expect(active()).toHaveTextContent('none');
  });
});
