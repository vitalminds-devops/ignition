'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { Combobox } from '@/components/forms/combobox';
import {
  ConfirmWarningsDialog,
  useWarningConfirmation,
} from '@/components/forms/confirm-warnings-dialog';
import { describedBy, FormField } from '@/components/forms/form-field';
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
import { Textarea } from '@/components/ui/textarea';
import { driverKeys, driverName } from '@/features/drivers/api';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialStep } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { vehicleKeys } from '@/features/vehicles/api';
import type { Vehicle } from '@/features/vehicles/api';
import type { Driver } from '@/features/drivers/api';
import { allOptions } from '@/lib/list-options';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  ASSIGNMENT_CHANGED_MESSAGE,
  assignmentKeys,
  assignmentNoteHint,
  assignmentsPath,
  getCurrentAssignment,
} from './api';
import type { Assignment, CreateAssignmentBody } from './api';

const schema = z.object({
  driverId: z.string().min(1, 'Choose a driver.'),
  vehicleId: z.string().min(1, 'Choose a vehicle.'),
  note: z.string().trim().max(500, assignmentNoteHint),
});
type Values = z.infer<typeof schema>;

const ASSIGN_TUTORIAL_ID = 'action:assignment.assign';

/** Shared by every entry point; the transfer step shows only for a transfer. */
const ASSIGN_STEPS: TutorialStep[] = [
  {
    target: 'assign-driver',
    title: 'Choose the driver',
    body: 'Pick an active driver, or check the one already chosen. A driver who has a vehicle shows its plate.',
  },
  {
    target: 'assign-vehicle',
    title: 'Choose the vehicle',
    body: 'Only company vehicles without a driver are listed.',
  },
  {
    target: 'assign-transfer',
    title: 'Check the transfer',
    body: 'The driver leaves their current vehicle, which becomes available.',
  },
  {
    target: 'assign-note',
    title: 'Add a note if it helps',
    body: 'For example, the route or how long the assignment lasts.',
  },
  {
    target: 'assign-save',
    title: 'Assign the driver',
    body: 'The assignment starts now. If the license has expired, you’re asked to confirm first.',
  },
];

interface Fixed {
  id: string;
  label: string;
}

/**
 * §4.8: assign a driver, or transfer them to another free vehicle. From the
 * driver page the driver is fixed; from the vehicle profile the vehicle is.
 * It sends the current assignment ids it loaded, so a stale form gets 409.
 */
export function AssignDialog({
  csrfToken,
  driver,
  vehicle,
  trigger,
  title = 'Assign driver',
  open: controlledOpen,
  onOpenChange,
  returnFocus,
}: {
  csrfToken: string;
  driver?: Fixed;
  vehicle?: Fixed;
  trigger?: ReactNode;
  title?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  returnFocus?: () => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const changeOpen = (next: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        size="md"
        onCloseAutoFocus={(event) => {
          if (returnFocus) {
            event.preventDefault();
            returnFocus();
          }
        }}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            The assignment starts now. A driver with a vehicle is transferred.
          </DialogDescription>
          <TutorialReplayLink
            id={ASSIGN_TUTORIAL_ID}
            className="-ml-3 self-start"
          />
        </DialogHeader>
        {open && (
          <AssignForm
            csrfToken={csrfToken}
            driver={driver}
            vehicle={vehicle}
            onDone={() => changeOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AssignForm({
  csrfToken,
  driver,
  vehicle,
  onDone,
}: {
  csrfToken: string;
  driver?: Fixed;
  vehicle?: Fixed;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [isChanged, setIsChanged] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      driverId: driver?.id ?? '',
      vehicleId: vehicle?.id ?? '',
      note: '',
    },
  });
  const driverId = useWatch({ control: form.control, name: 'driverId' });
  const vehicleId = useWatch({ control: form.control, name: 'vehicleId' });
  const drivers = useQuery({
    queryKey: [...driverKeys.lists, 'picker', { isActive: 'true' }],
    queryFn: ({ signal }) =>
      allOptions<Driver>('/drivers', { isActive: 'true' }, signal),
    enabled: !driver,
    retry: false,
  });
  const vehicles = useQuery({
    queryKey: [...vehicleKeys.lists, 'picker', { isDisposed: 'false' }],
    queryFn: ({ signal }) =>
      allOptions<Vehicle>('/vehicles', { isDisposed: 'false' }, signal),
    enabled: !vehicle,
    retry: false,
  });
  const driverCurrent = useCurrent({ driverId });
  const vehicleCurrent = useCurrent({ vehicleId });
  const confirmation = useWarningConfirmation<CreateAssignmentBody>(save);
  const isSubmitting = form.formState.isSubmitting;
  // Starts once the driver's current assignment is known, so a first Transfer includes its step.
  const [isTutorialReady, setIsTutorialReady] = useState(false);
  if (!isTutorialReady && !driverCurrent.isLoading) setIsTutorialReady(true);

  async function save(
    json: CreateAssignmentBody & { confirmWarnings?: string[] },
  ) {
    await getBrowserApi().request<Assignment>(assignmentsPath, {
      method: 'POST',
      json,
      csrfToken,
    });
    await queryClient.invalidateQueries({ queryKey: assignmentKeys.all });
    void queryClient.invalidateQueries({ queryKey: ['drivers'] });
    void queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    toast.success(
      driverCurrent.data ? 'Driver transferred' : 'Driver assigned',
    );
    onDone();
  }

  function showError(error: unknown): void {
    if (error instanceof ApiError && error.code === 'ASSIGNMENT_CHANGED') {
      setIsChanged(true);
      return;
    }
    const noteDetail =
      error instanceof ApiError
        ? error.details.find(({ field }) => field === 'note')
        : undefined;
    if (noteDetail) {
      form.setError(
        'note',
        { message: noteDetail.message },
        { shouldFocus: true },
      );
      return;
    }
    setMessage(
      error instanceof ApiError
        ? error.message
        : 'Could not save the assignment. Try again.',
    );
  }

  async function submit(values: Values): Promise<void> {
    setMessage('');
    setIsChanged(false);
    try {
      await confirmation.submit({
        driverId: values.driverId,
        vehicleId: values.vehicleId,
        expectedDriverAssignmentId: driverCurrent.data?.id ?? null,
        expectedVehicleAssignmentId: vehicleCurrent.data?.id ?? null,
        note: values.note || null,
      });
    } catch (error) {
      showError(error);
    }
  }

  async function refresh(): Promise<void> {
    setIsChanged(false);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: assignmentKeys.all }),
      queryClient.invalidateQueries({ queryKey: driverKeys.lists }),
      queryClient.invalidateQueries({ queryKey: vehicleKeys.lists }),
    ]);
  }

  const driverOptions = (drivers.data ?? []).map((option) => ({
    value: option.id,
    label:
      driverName(option) +
      (option.currentVehicle ? ` · ${option.currentVehicle.plateNumber}` : ''),
  }));
  const vehicleOptions = (vehicles.data ?? [])
    .filter((option) => option.ownership === 'COMPANY' && !option.currentDriver)
    .map((option) => ({
      value: option.id,
      label: `${option.plateNumber} · ${option.brand} ${option.model}`,
    }));
  const driverLabel =
    driver?.label ??
    driverOptions
      .find(({ value }) => value === driverId)
      ?.label.split(' · ')[0];
  const noteError = form.formState.errors.note?.message;

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="flex min-h-0 flex-1 flex-col"
    >
      {isTutorialReady && (
        <Tutorial
          id={ASSIGN_TUTORIAL_ID}
          label="Assign driver"
          steps={ASSIGN_STEPS}
        />
      )}
      <DialogBody className="gap-6">
        {isChanged && (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              {ASSIGNMENT_CHANGED_MESSAGE}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refresh()}
              >
                Refresh
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {message && (
          <Alert variant="destructive">
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        )}
        <div data-tour="assign-driver">
          {driver ? (
            <FixedField label="Driver" value={driver.label} />
          ) : (
            <Controller
              name="driverId"
              control={form.control}
              render={({ field, fieldState }) => (
                <Combobox
                  label="Driver"
                  options={driverOptions}
                  value={field.value}
                  onChange={field.onChange}
                  disabled={drivers.isPending}
                  error={fieldState.error?.message}
                />
              )}
            />
          )}
        </div>
        <div data-tour="assign-vehicle">
          {vehicle ? (
            <FixedField label="Vehicle" value={vehicle.label} />
          ) : (
            <Controller
              name="vehicleId"
              control={form.control}
              render={({ field, fieldState }) => (
                <Combobox
                  label="Vehicle"
                  options={vehicleOptions}
                  value={field.value}
                  onChange={field.onChange}
                  disabled={vehicles.isPending}
                  error={fieldState.error?.message}
                  hint="Company vehicles without a driver"
                />
              )}
            />
          )}
        </div>
        {driverCurrent.data && driverLabel && (
          <p
            className="text-[13px] text-muted-foreground"
            role="status"
            data-tour="assign-transfer"
          >
            This transfers {driverLabel} from{' '}
            {driverCurrent.data.vehicle.plateNumber}.
          </p>
        )}
        <FormField
          id="assignment-note"
          label="Note"
          optional
          hint={assignmentNoteHint}
          error={noteError}
        >
          <Textarea
            id="assignment-note"
            data-tour="assign-note"
            rows={3}
            maxLength={500}
            placeholder="Covers the Calapan route this week"
            aria-invalid={Boolean(noteError)}
            aria-describedby={describedBy('assignment-note', {
              error: noteError,
              hint: noteError ? undefined : assignmentNoteHint,
            })}
            {...form.register('note')}
          />
        </FormField>
      </DialogBody>
      <DialogFooter>
        <CancelButton disabled={isSubmitting} onClick={onDone} />
        <Button
          type="submit"
          data-tour="assign-save"
          isPending={isSubmitting}
          disabled={driverCurrent.isFetching || vehicleCurrent.isFetching}
        >
          {driverCurrent.data ? 'Transfer driver' : 'Assign driver'}
        </Button>
      </DialogFooter>
      <ConfirmWarningsDialog
        warnings={confirmation.confirmation?.warnings ?? null}
        onConfirm={confirmation.confirm}
        onCancel={confirmation.cancel}
        onError={showError}
      />
      <UnsavedChanges when={form.formState.isDirty} />
    </form>
  );
}

/** The current assignment the form saw; its id goes back to the API (AC-26.4). */
function useCurrent(filter: { driverId: string } | { vehicleId: string }) {
  const [id] = Object.values(filter);
  return useQuery({
    queryKey: [...assignmentKeys.all, 'current', filter],
    queryFn: ({ signal }) => getCurrentAssignment(filter, signal),
    enabled: Boolean(id),
    retry: false,
  });
}

function FixedField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1.5">
      <p className="text-[13px] font-medium">{label}</p>
      <p>{value}</p>
    </div>
  );
}
