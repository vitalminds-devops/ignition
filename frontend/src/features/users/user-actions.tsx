'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Ellipsis,
  KeyRound,
  Pencil,
  UserCheck,
  UserX,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { userKeys, usersPath, userUrl } from './api';
import type { UserAccount } from './api';
import {
  EditUserDialog,
  TEMPORARY_PASSWORD_TUTORIAL,
  TemporaryPasswordField,
} from './user-form-dialog';
import { generateTemporaryPassword } from './schemas';

interface ActionProps {
  user: UserAccount;
  actorId: string;
  csrfToken: string;
}

interface DialogControl {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Rendered as the Dialog trigger; without one, `returnFocus` moves focus on close. */
  trigger?: ReactNode;
  returnFocus?: () => void;
}

type RowDialog = 'edit' | 'reset' | 'status';

/**
 * Header actions on the user detail page: Reset password, Edit user (primary),
 * and a ⋯ menu that keeps Deactivate or Activate out of the main row.
 */
export function UserActions(props: ActionProps) {
  const { user } = props;
  const [dialog, setDialog] = useState<RowDialog | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  function focusEditButton(): void {
    editButton.current?.focus();
  }
  function focusMenuButton(): void {
    menuButton.current?.focus();
  }
  const control = (name: RowDialog) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : null),
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ResetPasswordDialog
        {...props}
        {...control('reset')}
        trigger={
          <Button variant="outline" data-tour="user-reset-password">
            Reset password
          </Button>
        }
      />
      <Button
        ref={editButton}
        data-tour="user-edit"
        onClick={() => setDialog('edit')}
      >
        <Pencil aria-hidden /> Edit user
      </Button>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="outline"
            size="icon"
            aria-label="More actions"
            data-tour="user-more"
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem
            variant={user.isActive ? 'destructive' : 'default'}
            onSelect={() => setDialog('status')}
          >
            {user.isActive ? <UserX aria-hidden /> : <UserCheck aria-hidden />}
            {user.isActive ? 'Deactivate' : 'Activate'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditUserDialog
        {...props}
        {...control('edit')}
        returnFocus={focusEditButton}
      />
      <StatusDialog
        {...props}
        {...control('status')}
        returnFocus={focusMenuButton}
      />
    </div>
  );
}

/** The ⋯ menu in each directory row; its dialogs return focus to the menu button. */
export function UserRowActions(props: ActionProps) {
  const { user } = props;
  const [dialog, setDialog] = useState<RowDialog | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  function focusMenuButton(): void {
    menuButton.current?.focus();
  }
  const control = (name: RowDialog) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : null),
  });
  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="ghost"
            size="icon-sm"
            aria-label={'Actions for ' + user.username}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => setDialog('edit')}>
            <Pencil aria-hidden /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog('reset')}>
            <KeyRound aria-hidden /> Reset password
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={usersPath + '/' + user.id}>
              <ArrowUpRight aria-hidden /> View details
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant={user.isActive ? 'destructive' : 'default'}
            onSelect={() => setDialog('status')}
          >
            {user.isActive ? <UserX aria-hidden /> : <UserCheck aria-hidden />}
            {user.isActive ? 'Deactivate' : 'Activate'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditUserDialog
        {...props}
        {...control('edit')}
        returnFocus={focusMenuButton}
      />
      <ResetPasswordDialog
        {...props}
        {...control('reset')}
        returnFocus={focusMenuButton}
      />
      <StatusDialog
        {...props}
        {...control('status')}
        returnFocus={focusMenuButton}
      />
    </>
  );
}

function closeAutoFocus(
  focus: DialogControl['returnFocus'],
): ((event: Event) => void) | undefined {
  if (!focus) return undefined;
  return (event) => {
    event.preventDefault();
    focus();
  };
}

const DEACTIVATE_TUTORIAL: TutorialRegistration = {
  id: 'action:user.deactivate',
  label: 'Deactivate user',
  steps: [
    {
      target: 'user-status-effect',
      title: 'Check what deactivating does',
      body: 'They’re signed out and can’t sign in. Their records and history stay.',
    },
    {
      target: 'user-status-confirm',
      title: 'Deactivate the user',
      body: 'You can activate them again later. Cancel leaves the account as it is.',
    },
  ],
};

const ACTIVATE_TUTORIAL: TutorialRegistration = {
  id: 'action:user.activate',
  label: 'Activate user',
  steps: [
    {
      target: 'user-status-effect',
      title: 'Check what activating does',
      body: 'They can sign in again with their current password.',
    },
    {
      target: 'user-status-confirm',
      title: 'Activate the user',
      body: 'If they forgot their password, use Reset password next.',
    },
  ],
};

const RESET_PASSWORD_TUTORIAL: TutorialRegistration = {
  id: 'action:user.reset-password',
  label: 'Reset password',
  steps: [
    {
      target: 'user-reset-effect',
      title: 'Check what resetting does',
      body: 'The user is signed out and must change the new password the next time they sign in.',
    },
    {
      target: 'user-reset-confirm',
      title: 'Reset the password',
      body: 'A new temporary password is generated and shown once. Cancel keeps the old one.',
    },
  ],
};

function usePendingAction() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  return { pending, setPending, message, setMessage };
}

function StatusDialog({
  user,
  csrfToken,
  actorId,
  open,
  onOpenChange,
  trigger,
  returnFocus: focusOnClose,
}: ActionProps & DialogControl) {
  const state = usePendingAction();
  const queryClient = useQueryClient();
  const router = useRouter();
  const action = user.isActive ? 'deactivate' : 'activate';
  const title = user.isActive ? 'Deactivate' : 'Activate';
  // Chosen on open: a save updates the user while the dialog is still mounted,
  // which must not start (and use up) the opposite tutorial.
  const [wasActiveOnOpen, setWasActiveOnOpen] = useState(user.isActive);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setWasActiveOnOpen(user.isActive);
  }
  const tutorial = wasActiveOnOpen ? DEACTIVATE_TUTORIAL : ACTIVATE_TUTORIAL;

  function changeOpen(next: boolean): void {
    if (state.pending) return;
    state.setMessage('');
    onOpenChange(next);
  }

  async function confirm(): Promise<void> {
    state.setPending(true);
    state.setMessage('');
    try {
      const updated = await getBrowserApi().request<UserAccount>(
        userUrl(user.id) + '/' + action,
        { method: 'POST', csrfToken },
      );
      queryClient.setQueryData(userKeys.detail(user.id), updated);
      void queryClient.invalidateQueries({ queryKey: userKeys.lists });
      toast.success(user.isActive ? 'User deactivated' : 'User activated');
      onOpenChange(false);
      if (user.id === actorId) router.refresh();
    } catch (error) {
      state.setMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not change the account status. Try again.',
      );
    } finally {
      state.setPending(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent onCloseAutoFocus={closeAutoFocus(focusOnClose)}>
        <Tutorial {...tutorial} />
        <AlertDialogHeader>
          <AlertDialogTitle>
            {title} {user.username}?
          </AlertDialogTitle>
          <AlertDialogDescription data-tour="user-status-effect">
            {user.isActive
              ? 'This signs them out and prevents them from signing in.'
              : 'This allows them to sign in again.'}
          </AlertDialogDescription>
          <TutorialReplayLink id={tutorial.id} className="-ml-3 self-start" />
        </AlertDialogHeader>
        {state.message && (
          <Alert variant="destructive">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={state.pending}>Cancel</AlertDialogCancel>
          <Button
            data-tour="user-status-confirm"
            variant={user.isActive ? 'destructive' : 'default'}
            isPending={state.pending}
            onClick={() => void confirm()}
          >
            {title} user
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ResetPasswordDialog({
  user,
  csrfToken,
  actorId,
  open,
  onOpenChange,
  trigger,
  returnFocus: focusOnClose,
}: ActionProps & DialogControl) {
  const state = usePendingAction();
  const [password, setPassword] = useState('');
  const router = useRouter();
  const queryClient = useQueryClient();

  function changeOpen(next: boolean): void {
    if (state.pending) return;
    state.setMessage('');
    onOpenChange(next);
    if (next) return;
    setPassword('');
    if (password && user.id === actorId) router.refresh();
  }

  async function reset(): Promise<void> {
    state.setPending(true);
    state.setMessage('');
    try {
      const temporaryPassword = generateTemporaryPassword(user.username);
      await getBrowserApi().request<void>(
        userUrl(user.id) + '/reset-password',
        {
          method: 'POST',
          csrfToken,
          json: { temporaryPassword },
        },
      );
      setPassword(temporaryPassword);
      if (user.id !== actorId) {
        void queryClient.invalidateQueries({
          queryKey: userKeys.detail(user.id),
        });
        void queryClient.invalidateQueries({ queryKey: userKeys.lists });
      }
    } catch (error) {
      state.setMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not reset the password. Try again.',
      );
    } finally {
      state.setPending(false);
    }
  }

  const doneLabel = user.id === actorId ? 'Done and sign out' : 'Done';
  const closeLabel = password ? doneLabel : 'Cancel';

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        size="sm"
        showCloseButton={false}
        onCloseAutoFocus={closeAutoFocus(focusOnClose)}
        onPointerDownOutside={(event) => {
          if (password) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (password) event.preventDefault();
        }}
      >
        {/* Once the password shows, only its own tutorial applies. */}
        {!password && <Tutorial {...RESET_PASSWORD_TUTORIAL} />}
        <DialogHeader>
          <DialogTitle>Reset password for {user.username}</DialogTitle>
          <DialogDescription data-tour="user-reset-effect">
            {password
              ? 'Copy this password now. It will be hidden when you close this dialog.'
              : 'This signs the user out. They must change the temporary password next time they sign in.'}
          </DialogDescription>
          <TutorialReplayLink
            id={
              password
                ? TEMPORARY_PASSWORD_TUTORIAL.id
                : RESET_PASSWORD_TUTORIAL.id
            }
            className="-ml-3 self-start"
          />
        </DialogHeader>
        {(state.message || password) && (
          <DialogBody className="gap-4">
            {state.message && (
              <Alert variant="destructive">
                <AlertDescription>{state.message}</AlertDescription>
              </Alert>
            )}
            {password && (
              <TemporaryPasswordField
                id="new-temporary-password"
                label="New temporary password"
                password={password}
              />
            )}
          </DialogBody>
        )}
        <DialogFooter>
          <Button
            variant={password ? 'default' : 'outline'}
            disabled={state.pending}
            onClick={() => changeOpen(false)}
          >
            {closeLabel}
          </Button>
          {!password && (
            <Button
              data-tour="user-reset-confirm"
              isPending={state.pending}
              onClick={() => void reset()}
            >
              Reset and generate password
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
