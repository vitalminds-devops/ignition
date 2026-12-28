// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { askBeforeLeaving, watchHistory } from '@/lib/unsaved-changes';
import { canReload } from '@/test/can-reload';
import { CancelButton, UnsavedChanges } from './unsaved-changes';

const closed = vi.fn();
afterEach(cleanup);

const question = () =>
  screen.queryByRole('alertdialog', { name: 'Discard your changes?' });
const answer = (name: string) =>
  userEvent.click(screen.getByRole('button', { name }));

function Plate() {
  const [plate, setPlate] = useState('');
  return (
    <>
      <input
        aria-label="Plate"
        value={plate}
        onChange={(event) => setPlate(event.target.value)}
      />
      <UnsavedChanges when={plate !== ''} />
    </>
  );
}

function VehiclesLink(props: { onClick: React.MouseEventHandler }) {
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- a plain link is enough here
    <a href="/vehicles" {...props}>
      Vehicles
    </a>
  );
}

function PlateDialog() {
  const [open, setOpen] = useState(true);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogTitle>New vehicle</DialogTitle>
        <DialogDescription>Add a vehicle.</DialogDescription>
        <Plate />
        <CancelButton onClick={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const closers: [string, () => Promise<unknown>, () => HTMLElement][] = [
  [
    'Escape',
    () => userEvent.keyboard('{Escape}'),
    () => screen.getByLabelText('Plate'),
  ],
  ['Close', () => answer('Close'), () => button('Close')],
  ['Cancel', () => answer('Cancel'), () => button('Cancel')],
];

it.each(closers)(
  'asks before %s closes a dialog with typed values (TC-UI-12)',
  async (_, close, opener) => {
    render(<PlateDialog />);
    await userEvent.type(screen.getByLabelText('Plate'), 'ABC 1234');
    await close();
    expect(question()).toBeInTheDocument();
    await answer('Keep editing');
    expect(question()).toBeNull();
    expect(screen.getByLabelText('Plate')).toHaveValue('ABC 1234');
    await waitFor(() => expect(opener()).toHaveFocus());

    await close();
    await answer('Discard changes');
    expect(screen.queryByRole('dialog')).toBeNull();
  },
);

it.each(closers)(
  'closes at once with %s when nothing was typed (TC-UI-12)',
  async (_, close) => {
    render(<PlateDialog />);
    const plate = screen.getByLabelText('Plate');
    await userEvent.type(plate, 'A');
    await userEvent.clear(plate);
    await close();
    expect(question()).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  },
);

it('asks before a link leaves a page form, then follows it (TC-UI-12)', async () => {
  const followed = vi.fn((event: React.MouseEvent) => event.preventDefault());
  render(
    <>
      <VehiclesLink onClick={followed} />
      <Plate />
    </>,
  );
  const link = screen.getByRole('link', { name: 'Vehicles' });
  await userEvent.click(link);
  expect(followed).toHaveBeenCalledOnce();

  await userEvent.type(screen.getByLabelText('Plate'), 'ABC 1234');
  await userEvent.click(link);
  expect(followed).toHaveBeenCalledOnce();
  await answer('Keep editing');
  expect(followed).toHaveBeenCalledOnce();
  await waitFor(() => expect(link).toHaveFocus());

  await userEvent.click(link);
  await answer('Discard changes');
  expect(followed).toHaveBeenCalledTimes(2);
});

it('leaves new-tab links alone (TC-UI-12)', async () => {
  render(
    <>
      <a href="/vehicles" target="_blank" onClick={(e) => e.preventDefault()}>
        Print
      </a>
      <Plate />
    </>,
  );
  await userEvent.type(screen.getByLabelText('Plate'), 'ABC 1234');
  await userEvent.click(screen.getByRole('link', { name: 'Print' }));
  expect(question()).toBeNull();
});

it('warns before a reload only while there are unsaved changes (TC-UI-12)', async () => {
  render(<Plate />);
  expect(canReload()).toBe(true);
  await userEvent.type(screen.getByLabelText('Plate'), 'ABC 1234');
  expect(canReload()).toBe(false);
  await userEvent.clear(screen.getByLabelText('Plate'));
  expect(canReload()).toBe(true);
});

it('asks before other actions that leave the page, such as sign-out (TC-UI-12)', async () => {
  const leave = vi.fn();
  render(<Plate />);
  askBeforeLeaving(leave);
  expect(leave).toHaveBeenCalledOnce();

  await userEvent.type(screen.getByLabelText('Plate'), 'ABC 1234');
  askBeforeLeaving(leave);
  expect(leave).toHaveBeenCalledOnce();
  await screen.findByRole('alertdialog');
  await answer('Discard changes');
  expect(leave).toHaveBeenCalledTimes(2);
});

it('closes a clean dialog over a changed page form without asking (TC-UI-12)', async () => {
  render(<Plate />);
  await userEvent.type(screen.getByLabelText('Plate'), 'ABC 1234');
  render(
    <Dialog open onOpenChange={closed}>
      <DialogContent>
        <DialogTitle>Preview</DialogTitle>
        <DialogDescription>A document.</DialogDescription>
      </DialogContent>
    </Dialog>,
  );
  await userEvent.keyboard('{Escape}');
  expect(closed).toHaveBeenCalledWith(false);
  expect(question()).toBeNull();
});

it('holds Back until the changes are discarded (TC-UI-12)', async () => {
  watchHistory();
  const router = vi.fn();
  window.addEventListener('popstate', router);
  window.history.pushState(null, '', '/list');
  window.history.pushState(null, '', '/form');
  render(<UnsavedChanges when />);

  window.history.back();
  await screen.findByRole('alertdialog');
  await waitFor(() => expect(window.location.pathname).toBe('/form'));
  await answer('Keep editing');
  expect(router).not.toHaveBeenCalled();

  window.history.back();
  await screen.findByRole('alertdialog');
  await waitFor(() => expect(window.location.pathname).toBe('/form'));
  await answer('Discard changes');
  await waitFor(() => expect(router).toHaveBeenCalledOnce());
  expect(window.location.pathname).toBe('/list');
  window.removeEventListener('popstate', router);
});

it('drops a question that a save made pointless (TC-UI-12)', async () => {
  const { rerender } = render(<UnsavedChanges when />);
  askBeforeLeaving(vi.fn());
  await screen.findByRole('alertdialog');
  rerender(<UnsavedChanges when={false} />);
  expect(question()).toBeNull();
  rerender(<UnsavedChanges when />);
  expect(question()).toBeNull();
});

it('leaves without a second warning after Discard, and guards the next form again (TC-UI-12)', async () => {
  const { unmount } = render(<UnsavedChanges when />);
  askBeforeLeaving(vi.fn());
  await screen.findByRole('alertdialog');
  expect(canReload()).toBe(false);
  await answer('Discard changes');
  // Offline, Next.js can load the next page in full, which would warn again.
  expect(canReload()).toBe(true);
  unmount();
  render(<UnsavedChanges when />);
  expect(canReload()).toBe(false);
});

it('ignores Escape while a dialog saves, but asks before a link leaves (TC-UI-12)', async () => {
  const followed = vi.fn((event: React.MouseEvent) => event.preventDefault());
  // As in the save dialogs, which stay open until the save ends.
  const onOpenChange = vi.fn();
  render(
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>New spare part</DialogTitle>
        <DialogDescription>Add a part.</DialogDescription>
        <VehiclesLink onClick={followed} />
        <UnsavedChanges when isSaving />
      </DialogContent>
    </Dialog>,
  );
  await userEvent.keyboard('{Escape}');
  expect(question()).toBeNull();
  expect(onOpenChange).toHaveBeenCalledOnce();

  await userEvent.click(screen.getByRole('link', { name: 'Vehicles' }));
  expect(question()).toBeInTheDocument();
  expect(followed).not.toHaveBeenCalled();
  expect(canReload()).toBe(false);
});
