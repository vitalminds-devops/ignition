'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Ellipsis, Pencil, UserCheck, UserX, Eraser } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { assignmentKeys } from '@/features/assignments/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { driverKeys, driverName, driverUrl } from './api';
import type { Driver } from './api';
import { EditDriverDialog } from './driver-form-dialog';

export interface DriverPermissions {
  canUpdate: boolean;
  canAnonymize: boolean;
}

type ActionDialog = 'edit' | 'status' | 'anonymize';
type DriverAction = 'deactivate' | 'activate' | 'anonymize';

const SUCCESS: Record<DriverAction, string> = {
  deactivate: 'Driver deactivated',
  activate: 'Driver activated',
  anonymize: 'Driver anonymized',
};

/** Posts a driver action and updates the cached driver and lists. */
function useDriverAction(driver: Driver, csrfToken: string) {
  const queryClient = useQueryClient();
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState('');

  async function run(action: DriverAction): Promise<boolean> {
    setIsPending(true);
    setMessage('');
    try {
      const updated = await getBrowserApi().request<Driver>(
        driverUrl(driver.id) + '/' + action,
        { method: 'POST', csrfToken },
      );
      queryClient.setQueryData(driverKeys.detail(driver.id), updated);
      void queryClient.invalidateQueries({ queryKey: driverKeys.lists });
      void queryClient.invalidateQueries({
        queryKey: driverKeys.history(driver.id),
      });
      void queryClient.invalidateQueries({ queryKey: assignmentKeys.all });
      toast.success(SUCCESS[action]);
      return true;
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? error.message
          : 'Could not save the change. Try again.',
      );
      return false;
    } finally {
      setIsPending(false);
    }
  }

  return { run, isPending, message, clearMessage: () => setMessage('') };
}

/**
 * The driver page's header actions: Edit driver, and a ⋯ menu with Deactivate
 * or Activate, plus Anonymize for Admins once the driver is inactive (NFR-08).
 */
export function DriverActions({
  driver,
  csrfToken,
  permissions,
}: {
  driver: Driver;
  csrfToken: string;
  permissions: DriverPermissions;
}) {
  const [dialog, setDialog] = useState<ActionDialog | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  if (!permissions.canUpdate || driver.anonymizedAt) return null;
  const canAnonymize = permissions.canAnonymize && !driver.isActive;
  const control = (name: ActionDialog) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : null),
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button ref={editButton} onClick={() => setDialog('edit')}>
        <Pencil aria-hidden /> Edit driver
      </Button>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={menuButton}
            variant="outline"
            size="icon"
            aria-label="More actions"
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem
            variant={driver.isActive ? 'destructive' : 'default'}
            onSelect={() => setDialog('status')}
          >
            {driver.isActive ? (
              <UserX aria-hidden />
            ) : (
              <UserCheck aria-hidden />
            )}
            {driver.isActive ? 'Deactivate' : 'Activate'}
          </DropdownMenuItem>
          {canAnonymize && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setDialog('anonymize')}
            >
              <Eraser aria-hidden /> Anonymize
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <EditDriverDialog
        driver={driver}
        csrfToken={csrfToken}
        {...control('edit')}
        returnFocus={() => editButton.current?.focus()}
      />
      <DriverStatusDialog
        driver={driver}
        csrfToken={csrfToken}
        {...control('status')}
        returnFocus={() => menuButton.current?.focus()}
      />
      {canAnonymize && (
        <AnonymizeDialog
          driver={driver}
          csrfToken={csrfToken}
          {...control('anonymize')}
          returnFocus={() => menuButton.current?.focus()}
        />
      )}
    </div>
  );
}

interface DialogProps {
  driver: Driver;
  csrfToken: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocus: () => void;
}

export function DriverStatusDialog({
  driver,
  csrfToken,
  open,
  onOpenChange,
  returnFocus,
}: DialogProps) {
  const action = useDriverAction(driver, csrfToken);
  const verb = driver.isActive ? 'Deactivate' : 'Activate';

  function changeOpen(next: boolean): void {
    if (action.isPending) return;
    action.clearMessage();
    onOpenChange(next);
  }

  async function confirm(): Promise<void> {
    if (await action.run(driver.isActive ? 'deactivate' : 'activate'))
      onOpenChange(false);
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {verb} {driverName(driver)}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {driver.isActive
              ? 'This also ends the current assignment. A linked Driver login is signed out and can’t sign in.'
              : 'The driver can be assigned again, and a linked Driver login can sign in.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {action.message && (
          <Alert variant="destructive">
            <AlertDescription>{action.message}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={action.isPending}>
            Cancel
          </AlertDialogCancel>
          <Button
            variant={driver.isActive ? 'destructive' : 'default'}
            isPending={action.isPending}
            onClick={() => void confirm()}
          >
            {verb} driver
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** NFR-08: irreversible, so the officer types the driver's last name first. */
function AnonymizeDialog({
  driver,
  csrfToken,
  open,
  onOpenChange,
  returnFocus,
}: DialogProps) {
  const action = useDriverAction(driver, csrfToken);
  const [typed, setTyped] = useState('');
  const inputId = useId();
  const matches =
    typed.trim().toLowerCase() === driver.lastName.trim().toLowerCase();

  function changeOpen(next: boolean): void {
    if (action.isPending) return;
    action.clearMessage();
    setTyped('');
    onOpenChange(next);
  }

  async function confirm(): Promise<void> {
    if (await action.run('anonymize')) changeOpen(false);
  }

  return (
    <AlertDialog open={open} onOpenChange={changeOpen}>
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Anonymize {driverName(driver)}?</AlertDialogTitle>
          <AlertDialogDescription>
            This replaces their name, birthdate, contact number, and license
            number, and deletes the license images. Trips, fuel, and assignments
            stay. It can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={inputId} className="text-[13px]">
            Type the last name, {driver.lastName}, to confirm
          </Label>
          <Input
            id={inputId}
            autoComplete="off"
            placeholder={driver.lastName}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        {action.message && (
          <Alert variant="destructive">
            <AlertDescription>{action.message}</AlertDescription>
          </Alert>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={action.isPending}>
            Cancel
          </AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={!matches}
            isPending={action.isPending}
            onClick={() => void confirm()}
          >
            Anonymize driver
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
