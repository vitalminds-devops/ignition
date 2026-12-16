'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Fuel, Plus } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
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
import type { Vehicle } from '@/features/vehicles/api';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { formatManilaDate } from '@/lib/formatters';
import { consumerLabel, fuelEntryUrl, fuelKeys } from './api';
import type { FuelEntry } from './api';
import { FuelForm } from './fuel-form';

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
  children,
}: Control & { title: string; description: string; children: ReactNode }) {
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
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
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
        <DialogHeader>
          <DialogTitle>Add invoice</DialogTitle>
          <DialogDescription>
            {consumerLabel(entry)}, {formatManilaDate(entry.purchaseDate)}, PO{' '}
            {entry.poNumber}
          </DialogDescription>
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
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => changeOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" isPending={isPending}>
              Add invoice
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
