'use client';

import { Check, Copy, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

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
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { describedBy, FormField } from '@/components/forms/form-field';
import { roleLabels } from '@/features/auth/session';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { usersPath } from './api';
import type { UserAccount } from './api';
import { UserForm } from './user-form';
import type { PresetDriver } from './user-form';

const COPIED_RESET_MS = 2000;

interface SessionProps {
  actorId: string;
  csrfToken: string;
}

/** Read-only temporary password with a Copy button; shown once after it is set. */
export function TemporaryPasswordField({
  id,
  label,
  password,
}: {
  id: string;
  label: string;
  password: string;
}) {
  const [isCopied, setIsCopied] = useState(false);
  const [copyError, setCopyError] = useState('');

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(password);
      setCopyError('');
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), COPIED_RESET_MS);
    } catch {
      setCopyError('Clipboard unavailable. Select and copy the password.');
    }
  }

  return (
    <FormField id={id} label={label} error={copyError || undefined}>
      <Tutorial {...TEMPORARY_PASSWORD_TUTORIAL} />
      <InputGroup data-tour="temporary-password">
        <InputGroupInput
          id={id}
          readOnly
          autoComplete="off"
          value={password}
          aria-describedby={describedBy(id, { error: copyError })}
          onFocus={(event) => event.currentTarget.select()}
          className="font-mono"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label={isCopied ? 'Password copied' : 'Copy password'}
            onClick={() => void copy()}
          >
            {isCopied ? <Check aria-hidden /> : <Copy aria-hidden />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <span role="status" className="sr-only">
        {isCopied ? 'Password copied' : ''}
      </span>
    </FormField>
  );
}

const SAVE_USER_STEP = {
  target: 'user-save',
  title: 'Create the user',
  body: 'The temporary password shows once after saving, so give it to them then.',
};

/** Add user on Users. */
const CREATE_USER_TUTORIAL: TutorialRegistration = {
  id: 'action:user.create',
  label: 'Add user',
  steps: [
    {
      target: 'user-access',
      title: 'Choose the role',
      body: 'The role decides what they can see and do. Turn on Can approve job orders for staff who approve them; Drivers can’t.',
    },
    {
      target: 'user-sign-in',
      title: 'Choose the username',
      body: 'They sign in with it. Email is optional.',
    },
    {
      target: 'user-temporary-password',
      title: 'Set a temporary password',
      body: 'Generate one or type at least 10 characters. They change it the first time they sign in.',
    },
    SAVE_USER_STEP,
  ],
};

const EDIT_USER_TUTORIAL: TutorialRegistration = {
  id: 'action:user.edit',
  label: 'Edit user',
  steps: [
    {
      target: 'user-access',
      title: 'Change the role or approval access',
      body: 'Turn Can approve job orders on or off to grant or remove approval. Nobody approves their own job orders.',
    },
    {
      target: 'user-sign-in',
      title: 'Correct the sign-in details',
      body: 'A new username takes effect the next time they sign in.',
    },
    {
      target: 'user-save',
      title: 'Save the changes',
      body: 'They apply on the user’s next action. The audit log records the change.',
    },
  ],
};

/** Starts wherever a temporary password shows: Add user, Create login, Reset password. */
export const TEMPORARY_PASSWORD_TUTORIAL: TutorialRegistration = {
  id: 'action:user.temporary-password',
  label: 'Copy the temporary password',
  steps: [
    {
      target: 'temporary-password',
      title: 'Copy the temporary password now',
      body: 'It shows only here. Give it to the user; they choose their own password the first time they sign in.',
    },
  ],
};

/** Create login on a driver; plain Add user has its own tutorial. */
const CREATE_LOGIN_TUTORIAL: TutorialRegistration = {
  id: 'action:driver-login.create',
  label: 'Create login',
  steps: [
    {
      target: 'user-sign-in',
      title: 'Choose the username',
      body: 'The driver signs in with it on their phone. Email is optional for a driver.',
    },
    {
      target: 'user-temporary-password',
      title: 'Set a temporary password',
      body: 'Generate one or type at least 10 characters. The driver changes it the first time they sign in.',
    },
    {
      target: 'user-save',
      title: 'Create the login',
      body: 'The temporary password shows once after saving, so give it to the driver then.',
    },
  ],
};

/**
 * Add user: the form, then a "User created" step that shows the temporary
 * password once. Outside clicks never close it, so typed values are not lost.
 */
export function AddUserDialog({
  actorId,
  csrfToken,
  driver,
  trigger,
  onOpenChange,
}: SessionProps & {
  /** Starts the form as this driver's login (Create login on a driver). */
  driver?: PresetDriver;
  trigger?: ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const formTutorial = driver ? CREATE_LOGIN_TUTORIAL : CREATE_USER_TUTORIAL;
  const [created, setCreated] = useState<{
    user: UserAccount;
    password: string;
  } | null>(null);

  function changeOpen(next: boolean): void {
    if (next) setCreated(null);
    setOpen(next);
    onOpenChange?.(next);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button data-tour="user-create">
            <Plus aria-hidden /> Add user
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          if (created) event.preventDefault();
        }}
        showCloseButton={!created}
      >
        {created ? (
          <CreatedStep
            user={created.user}
            password={created.password}
            onDone={() => changeOpen(false)}
          />
        ) : (
          <>
            <Tutorial {...formTutorial} />
            <DialogHeader>
              <DialogTitle>Add user</DialogTitle>
              <DialogDescription>
                Create an account for office staff or a driver.
              </DialogDescription>
              <TutorialReplayLink
                id={formTutorial.id}
                className="-ml-3 self-start"
              />
            </DialogHeader>
            <UserForm
              driver={driver}
              actorId={actorId}
              csrfToken={csrfToken}
              onCancel={() => changeOpen(false)}
              onSaved={(user, password) =>
                setCreated({ user, password: password ?? '' })
              }
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreatedStep({
  user,
  password,
  onDone,
}: {
  user: UserAccount;
  password: string;
  onDone: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>User created</DialogTitle>
        <DialogDescription>
          Give {user.firstName} {user.lastName} this temporary password now. It
          won&apos;t be shown again.
        </DialogDescription>
        <TutorialReplayLink
          id={TEMPORARY_PASSWORD_TUTORIAL.id}
          className="-ml-3 self-start"
        />
      </DialogHeader>
      <DialogBody className="gap-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 rounded-lg bg-muted px-4 py-3 text-sm">
          <dt className="text-muted-foreground">Username</dt>
          <dd className="font-mono">{user.username}</dd>
          <dt className="text-muted-foreground">Role</dt>
          <dd>{roleLabels[user.role]}</dd>
        </dl>
        <TemporaryPasswordField
          id="created-temporary-password"
          label="Temporary password"
          password={password}
        />
      </DialogBody>
      <DialogFooter>
        <Button asChild variant="outline">
          <Link href={usersPath + '/' + user.id}>Open user</Link>
        </Button>
        <Button onClick={onDone}>Done</Button>
      </DialogFooter>
    </>
  );
}

/** Edit an account from the directory; sends only the changed fields. */
export function EditUserDialog({
  user,
  actorId,
  csrfToken,
  open,
  onOpenChange,
  returnFocus,
}: SessionProps & {
  user: UserAccount;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          if (!returnFocus) return;
          event.preventDefault();
          returnFocus();
        }}
      >
        <Tutorial {...EDIT_USER_TUTORIAL} />
        <DialogHeader>
          <DialogTitle>
            Edit {user.firstName} {user.lastName}
          </DialogTitle>
          <DialogDescription>
            Changes apply on their next action.
          </DialogDescription>
          <TutorialReplayLink
            id={EDIT_USER_TUTORIAL.id}
            className="-ml-3 self-start"
          />
        </DialogHeader>
        <UserForm
          user={user}
          actorId={actorId}
          csrfToken={csrfToken}
          onCancel={() => onOpenChange(false)}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
