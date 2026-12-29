'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { JSX, RefObject } from 'react';
import { toast } from 'sonner';
import type { Session } from '@/features/auth/session';
import { clearOfflineCopies } from '@/features/outbox/offline-copy';
import {
  countUnsentEntries,
  UnsentEntriesDialog,
} from '@/features/outbox/unsent-entries-dialog';
import { clearCachedPages } from '@/features/pwa/service-worker';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { useGuardedAction } from '@/features/tutorials/use-guarded-action';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { allowLeaving, askBeforeLeaving } from '@/lib/unsaved-changes';

async function leaveToLogin(userId: string): Promise<void> {
  // The next person on this phone must not see this driver's cached pages or
  // saved trip context. Outbox entries stay for this user's next sign-in (AC-43.2).
  await Promise.all([
    clearCachedPages().catch(() => undefined),
    clearOfflineCopies(userId).catch(() => undefined),
  ]);
  allowLeaving();
  window.location.replace(new URL('/login', window.location.origin));
}

function signOutSteps(isDriver: boolean): TutorialStep[] {
  return [
    {
      target: 'account-menu',
      title: 'Sign out of Ignition',
      body: isDriver
        ? 'Sign in again with your username and password. If entries still wait in the Outbox, you’re asked first.'
        : 'Always sign out on a shared computer. Sign in again with your username and password.',
    },
  ];
}

interface SignOut {
  isPending: boolean;
  /** For the Sign out item's `onSelect`. */
  choose: () => void;
  /** For the menu's content: signs out once the menu has closed. */
  onCloseAutoFocus: (event: Event) => void;
  dialog: JSX.Element;
}

/** Signing out from an account menu, office or driver. Render `dialog` beside the menu; the first-use tip points at `menuButton`. */
export function useSignOut(
  { user, csrfToken }: Session,
  menuButton: RefObject<HTMLButtonElement | null>,
): SignOut {
  const [unsentCount, setUnsentCount] = useState<number | null>(null);
  const logout = useMutation({
    // Fails right away without signal; paused, it would sign the person out later (#432).
    networkMode: 'always',
    mutationFn: () =>
      getBrowserApi().request('/auth/logout', { method: 'POST', csrfToken }),
    onSuccess: () => leaveToLogin(user.id),
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 401) {
        await leaveToLogin(user.id);
        return;
      }
      toast.error('Unable to sign out.', {
        description:
          error instanceof ApiError && error.requestId
            ? 'Request ID ' + error.requestId
            : undefined,
      });
    },
  });

  async function signOut(): Promise<void> {
    // This can still be canceled or fail, which keeps the form open.
    allowLeaving(false);
    const count =
      user.role === 'DRIVER' ? await countUnsentEntries(user.id) : 0;
    if (count) setUnsentCount(count);
    else logout.mutate();
  }
  const guardedSignOut = useGuardedAction(
    {
      id: 'action:account.sign-out',
      label: 'Sign out',
      steps: signOutSteps(user.role === 'DRIVER'),
      // It's on every page; listing it would turn every page replay into a menu.
      isListed: false,
    },
    () => askBeforeLeaving(() => void signOut()),
  );
  const isSignOutChosen = useRef(false);

  return {
    isPending: logout.isPending,
    choose: () => {
      isSignOutChosen.current = true;
    },
    onCloseAutoFocus: (event) => {
      // Sign out is gone once the menu closes, so the tip points at the menu button.
      if (!isSignOutChosen.current) return;
      isSignOutChosen.current = false;
      event.preventDefault();
      menuButton.current?.focus();
      guardedSignOut({ currentTarget: menuButton.current });
    },
    dialog: (
      <UnsentEntriesDialog
        count={unsentCount}
        onConfirm={() => {
          setUnsentCount(null);
          logout.mutate();
        }}
        onCancel={() => setUnsentCount(null)}
      />
    ),
  };
}
