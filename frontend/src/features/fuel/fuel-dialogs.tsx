'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Fuel, Plus } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { describedBy, FormField } from '@/components/forms/form-field';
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
import { Input } from '@/components/ui/input';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import type { Vehicle } from '@/features/vehicles/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import { consumerLabel, fuelEntryUrl, fuelKeys } from './api';
import type { FuelEntry } from './api';
import { FuelForm } from './fuel-form';

const CREATE_TUTORIAL: TutorialRegistration = {
  id: 'action:fuel-entry.create',
  label: 'Record fuel',
  steps: [
    {
      target: 'fuel-purchase',
      title: 'Choose what the fuel is for',
      body: 'Pick the date and a vehicle or a container. For a vehicle, enter the odometer at the pump; the driver fills in from the current assignment.',
    },
    {
      target: 'fuel-payment',
      title: 'Enter the PO and amounts',
      body: 'Add the PO number and amount, the actual amount, and the liters. No sales invoice yet? Leave it blank and add it later.',
    },
    {
      target: 'fuel-charge',
      title: 'Choose who pays for it',
      body: 'Pick the department and site area the fuel is charged to. Add a note if the office needs one.',
    },
    {
      target: 'fuel-save',
      title: 'Record the fuel',
      body: 'An odometer reading that jumps or goes backward asks you to confirm first.',
    },
  ],
};

const EDIT_TUTORIAL: TutorialRegistration = {
  id: 'action:fuel-entry.edit',
  label: 'Edit fuel entry',
  steps: [
    {
      target: 'fuel-purchase',
      title: 'Correct the purchase',
      body: 'Fix the date, the vehicle or container, the odometer, or the driver.',
    },
    {
      target: 'fuel-payment',
      title: 'Correct the PO and amounts',
      body: 'Fix the PO, the amounts, the liters, or the sales invoice.',
    },
    {
      target: 'fuel-charge',
      title: 'Correct who pays for it',
      body: 'Change the department, site area, or note.',
    },
    {
      target: 'fuel-save',
      title: 'Save the changes',
      body: 'Only what you changed is saved. The audit trail keeps the old values.',
    },
  ],
};

const INVOICE_TUTORIAL: TutorialRegistration = {
  id: 'action:fuel-entry.invoice',
  label: 'Add invoice',
  steps: [
    {
      target: 'fuel-invoice',
      title: 'Type the sales invoice number',
      body: 'Copy it from the station’s sales invoice. The entry then leaves the Missing invoice filter.',
    },
    {
      target: 'fuel-invoice-save',
      title: 'Add the invoice',
      body: 'Cancel closes this without changing the entry.',
    },
  ],
};

interface Control {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger?: ReactNode;
  returnFocus?: () => void;
}

function FuelDialog({
  title,
  description,
  open,
  onOpenChange,
  trigger,
  returnFocus,
  tutorial,
  children,
}: Control & {
  title: string;
  description: string;
  tutorial: TutorialRegistration;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          if (!returnFocus) return;
          event.preventDefault();
          returnFocus();
        }}
      >
        <Tutorial {...tutorial} />
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
          <TutorialReplayLink id={tutorial.id} className="-ml-3 self-start" />
        </DialogHeader>
        {/* Mounted only while open, so each opening gets a fresh Idempotency-Key. */}
        {open && children}
      </DialogContent>
    </Dialog>
  );
}

/** New fuel entry on `/fuel`. */
export function AddFuelDialog({ csrfToken }: { csrfToken: string }) {
  const [open, setOpen] = useState(false);
  return (
    <FuelDialog
      title="New fuel entry"
      description="Record one fuel purchase for a vehicle or a container."
      open={open}
      onOpenChange={setOpen}
      tutorial={CREATE_TUTORIAL}
      trigger={
        <Button data-tour="fuel-create">
          <Plus aria-hidden />
          New entry
        </Button>
      }
    >
      <FuelForm
        csrfToken={csrfToken}
        onCancel={() => setOpen(false)}
        onSaved={() => setOpen(false)}
      />
    </FuelDialog>
  );
}

/** Record fuel on the vehicle profile, with the vehicle filled in. */
export function RecordFuelButton({
  vehicle,
  csrfToken,
  open: controlledOpen,
  onOpenChange,
  trigger,
  returnFocus,
}: {
  vehicle: Vehicle;
  csrfToken: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  returnFocus?: () => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const changeOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  return (
    <FuelDialog
      title={'Record fuel for ' + vehicle.plateNumber}
      description="Record one fuel purchase for this vehicle."
      open={open}
      onOpenChange={changeOpen}
      returnFocus={returnFocus}
      tutorial={CREATE_TUTORIAL}
      trigger={
        trigger ??
        (controlledOpen === undefined ? (
          <Button variant="outline">
            <Fuel aria-hidden />
            Record fuel
          </Button>
        ) : undefined)
      }
    >
      <FuelForm
        vehicle={vehicle}
        csrfToken={csrfToken}
        onCancel={() => changeOpen(false)}
        onSaved={() => changeOpen(false)}
      />
    </FuelDialog>
  );
}

export function EditFuelDialog({
  entry,
  csrfToken,
  ...control
}: Control & { entry: FuelEntry; csrfToken: string }) {
  return (
    <FuelDialog
      {...control}
      tutorial={EDIT_TUTORIAL}
      title={`Edit fuel entry, ${consumerLabel(entry)}`}
      description={`Purchased ${formatManilaDate(entry.purchaseDate)}. The audit trail keeps the old values.`}
    >
      <FuelForm
        entry={entry}
        csrfToken={csrfToken}
        onCancel={() => control.onOpenChange(false)}
        onSaved={() => control.onOpenChange(false)}
      />
    </FuelDialog>
  );
}

/** AC-15.1: adds the sales invoice to an entry that lacks one. */
export function AddInvoiceDialog({
  entry,
  csrfToken,
  open,
  onOpenChange,
  trigger,
  returnFocus,
}: Control & { entry: FuelEntry; csrfToken: string }) {
  const queryClient = useQueryClient();
  const [invoice, setInvoice] = useState('');
  const [error, setError] = useState('');
  const [isPending, setIsPending] = useState(false);
  const inputId = 'add-invoice-' + entry.id;

  function changeOpen(next: boolean): void {
    if (isPending) return;
    setInvoice('');
    setError('');
    onOpenChange(next);
  }

  async function save(): Promise<void> {
    const salesInvoice = invoice.trim();
    if (!salesInvoice) {
      setError('Enter the sales invoice.');
      return;
    }
    if (salesInvoice.length > 50) {
      setError('Use 50 characters or fewer.');
      return;
    }
    setIsPending(true);
    try {
      const saved = await getBrowserApi().request<FuelEntry>(
        fuelEntryUrl(entry.id),
        { method: 'PATCH', json: { salesInvoice }, csrfToken },
      );
      queryClient.setQueryData(fuelKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: fuelKeys.lists });
      toast.success('Invoice added');
      setIsPending(false);
      changeOpen(false);
    } catch (cause) {
      setIsPending(false);
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not save the invoice. Try again.',
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        size="sm"
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          if (!returnFocus) return;
          event.preventDefault();
          returnFocus();
        }}
      >
        <Tutorial {...INVOICE_TUTORIAL} />
        <DialogHeader>
          <DialogTitle>Add invoice</DialogTitle>
          <DialogDescription>
            {consumerLabel(entry)}, {formatManilaDate(entry.purchaseDate)}, PO{' '}
            {entry.poNumber}
          </DialogDescription>
          <TutorialReplayLink
            id={INVOICE_TUTORIAL.id}
            className="-ml-3 self-start"
          />
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <DialogBody>
            <FormField id={inputId} label="Sales invoice" error={error}>
              <Input
                data-tour="fuel-invoice"
                id={inputId}
                autoFocus
                maxLength={50}
                placeholder="SI-000123"
                value={invoice}
                aria-invalid={Boolean(error)}
                aria-describedby={describedBy(inputId, { error })}
                onChange={(event) => setInvoice(event.target.value)}
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <CancelButton
              disabled={isPending}
              onClick={() => changeOpen(false)}
            />
            <Button
              type="submit"
              isPending={isPending}
              data-tour="fuel-invoice-save"
            >
              Add invoice
            </Button>
          </DialogFooter>
          <UnsavedChanges when={invoice !== ''} isSaving={isPending} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
