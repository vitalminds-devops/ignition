'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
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
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { userKeys, userUrl } from './api';
import type { UserAccount } from './api';
import { generateTemporaryPassword } from './schemas';

interface ActionProps {
  user: UserAccount;
  actorId: string;
  csrfToken: string;
}

export function UserActions(props: ActionProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <StatusAction {...props} />
      <ResetAction {...props} />
    </div>
  );
}

function useDialogState() {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  function changeOpen(next: boolean): void {
    if (pending) return;
    setMessage('');
    setOpen(next);
  }
  return {
    open,
    setOpen,
    changeOpen,
    pending,
    setPending,
    message,
    setMessage,
  };
}

function StatusAction({ user, csrfToken, actorId }: ActionProps) {
  const state = useDialogState();
  const queryClient = useQueryClient();
  const router = useRouter();
  const action = user.isActive ? 'deactivate' : 'activate';
  const title = user.isActive ? 'Deactivate' : 'Activate';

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
      state.setOpen(false);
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
    <AlertDialog open={state.open} onOpenChange={state.changeOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="outline">{title}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {title} {user.username}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {user.isActive
              ? 'This signs them out and prevents them from signing in.'
              : 'This allows them to sign in again.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {state.message && (
          <Alert variant="destructive">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={state.pending}>Cancel</AlertDialogCancel>
          <Button
            variant={user.isActive ? 'destructive' : 'default'}
            disabled={state.pending}
            onClick={() => void confirm()}
          >
            {title} user
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function ResetAction({ user, csrfToken, actorId }: ActionProps) {
  const state = useDialogState();
  const [password, setPassword] = useState('');
  const router = useRouter();
  const queryClient = useQueryClient();

  function changeOpen(next: boolean): void {
    if (state.pending) return;
    state.changeOpen(next);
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

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(password);
      toast.success('Temporary password copied');
    } catch {
      state.setMessage('Clipboard unavailable. Select and copy the password.');
    }
  }

  return (
    <Dialog open={state.open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Reset password</Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        onPointerDownOutside={(event) => {
          if (password) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (password) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Reset password for {user.username}</DialogTitle>
          <DialogDescription>
            {password
              ? 'Copy this password now. It will be hidden when you close this dialog.'
              : 'This signs the user out. They must change the temporary password next time they sign in.'}
          </DialogDescription>
        </DialogHeader>
        {state.message && (
          <Alert variant="destructive">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        )}
        {password && (
          <div className="space-y-2">
            <Label htmlFor="new-temporary-password">
              New temporary password
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="new-temporary-password"
                readOnly
                autoComplete="off"
                value={password}
                className="min-w-40 flex-1 font-mono"
              />
              <Button variant="outline" onClick={() => void copy()}>
                Copy
              </Button>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant={password ? 'default' : 'outline'}
            disabled={state.pending}
            onClick={() => changeOpen(false)}
          >
            {password
              ? user.id === actorId
                ? 'Done and sign out'
                : 'Done'
              : 'Cancel'}
          </Button>
          {!password && (
            <Button disabled={state.pending} onClick={() => void reset()}>
              Reset and generate password
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
