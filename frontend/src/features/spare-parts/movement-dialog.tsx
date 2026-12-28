'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { Combobox } from '@/components/forms/combobox';
import { DatePicker } from '@/components/forms/date-picker';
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
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { EARLIEST_WORK_DAY, manilaToday } from '@/lib/formatters';
import { useManilaToday } from '@/lib/use-manila-today';
import { hasTypedChanges } from '@/lib/unsaved-changes';
import { allMovements, allOptions, ledgerKey, partsKey } from './api';
import type { SparePart } from './api';
import {
  movementBody,
  outstandingReturns,
  stockLimitWarning,
} from './stock-rules';
import type { MovementType } from './stock-rules';

const labels = {
  RECEIVED: 'Receive',
  ISSUED: 'Issue',
  RETURNED: 'Return',
  ADJUSTED: 'Adjust',
} as const;
const types = Object.keys(labels) as MovementType[];
type TabState = {
  date: string;
  vehicleId?: string;
  vendorId?: string;
  jobOrderId?: string;
};
type TabsState = Record<MovementType, TabState>;

function movementTutorial(
  type: MovementType,
  fields: { title: string; body: string },
): TutorialRegistration {
  return {
    id: `action:stock-movement.${labels[type].toLowerCase()}`,
    label: `${labels[type]} stock`,
    steps: [
      {
        target: 'movement-type',
        title: 'Choose the movement type',
        body: 'Receive, Issue, Return, or Adjust. Each type asks for its own details.',
      },
      { target: 'movement-fields', ...fields },
      {
        target: 'movement-save',
        title: 'Save the movement',
        body: 'A saved movement can’t be edited. To fix a mistake, record an adjustment.',
      },
    ],
  };
}

/** Only the selected type's tutorial is registered (UI flows §6). */
const MOVEMENT_TUTORIALS: Record<MovementType, TutorialRegistration> = {
  RECEIVED: movementTutorial('RECEIVED', {
    title: 'Enter what arrived',
    body: 'Add the quantity, unit price, vendor, and delivery reference. Stock on hand goes up.',
  }),
  ISSUED: movementTutorial('ISSUED', {
    title: 'Enter what was issued',
    body: 'Pick the company vehicle and, if there is one, its job order. You can’t issue more than is in stock.',
  }),
  RETURNED: movementTutorial('RETURNED', {
    title: 'Enter what came back',
    body: 'Pick the vehicle it was issued to and say why. You can return up to what that vehicle still holds.',
  }),
  ADJUSTED: movementTutorial('ADJUSTED', {
    title: 'Enter the correction',
    body: 'Type a positive or negative change after a count, and the reason. Stock can’t go below zero.',
  }),
};

export function RecordMovementButton({
  part,
  csrfToken,
  trigger,
  open: controlledOpen,
  onOpenChange,
  returnFocus,
}: {
  part: SparePart;
  csrfToken: string;
  trigger?: ReactNode;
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
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!pending) changeOpen(value);
      }}
    >
      {(trigger || controlledOpen === undefined) && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button data-tour="part-record-movement">Record movement</Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent
        size="lg"
        onCloseAutoFocus={(event) => {
          if (returnFocus) {
            event.preventDefault();
            returnFocus();
          }
        }}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Record movement</DialogTitle>
          <DialogDescription>
            {part.name} · {part.currentStock} in stock
          </DialogDescription>
          {Object.values(MOVEMENT_TUTORIALS).map(({ id }) => (
            <TutorialReplayLink key={id} id={id} className="-ml-3 self-start" />
          ))}
        </DialogHeader>
        {open && (
          <MovementForm
            part={part}
            csrfToken={csrfToken}
            pending={pending}
            setPending={setPending}
            onDone={() => changeOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function MovementForm({
  part,
  csrfToken,
  pending,
  setPending,
  onDone,
}: {
  part: SparePart;
  csrfToken: string;
  pending: boolean;
  setPending: (pending: boolean) => void;
  onDone: () => void;
}) {
  const cache = useQueryClient();
  const today = useManilaToday();
  const id = useId();
  const [key] = useState(() => crypto.randomUUID());
  const [tab, setTab] = useState<MovementType>('RECEIVED');
  useTutorial(MOVEMENT_TUTORIALS[tab]);
  const [openedOn] = useState(manilaToday);
  const [fields, setFields] = useState<TabsState>({
    RECEIVED: { date: openedOn },
    ISSUED: { date: openedOn },
    RETURNED: { date: openedOn },
    ADJUSTED: { date: openedOn },
  });
  const [isTyped, setIsTyped] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draftQuantities, setDraftQuantities] = useState<
    Partial<Record<MovementType, string>>
  >({});
  const isChanged =
    isTyped ||
    Object.values(draftQuantities).some(Boolean) ||
    Object.values(fields).some(
      ({ date, ...choices }) =>
        date !== openedOn || Object.values(choices).some(Boolean),
    );
  const [failure, setFailure] = useState('');
  const vendors = useQuery({
    queryKey: [partsKey[0], 'vendor-options'],
    queryFn: ({ signal }) =>
      allOptions<{ id: string; name: string }>(
        '/vendors',
        { isActive: 'true' },
        signal,
      ),
    enabled: tab === 'RECEIVED',
  });
  const vehicles = useQuery({
    queryKey: [partsKey[0], 'vehicle-options'],
    queryFn: ({ signal }) =>
      allOptions<{ id: string; plateNumber: string }>(
        '/vehicles',
        { ownership: 'COMPANY', isDisposed: 'false' },
        signal,
      ),
    enabled: tab === 'ISSUED',
  });
  const issueVehicleId = fields.ISSUED.vehicleId;
  const orders = useQuery({
    queryKey: ['job-orders', 'stock-picker', issueVehicleId],
    queryFn: async ({ signal }) => {
      const rows = await allOptions<{
        id: string;
        number: string;
        status: string;
      }>('/job-orders', { vehicleId: issueVehicleId ?? '' }, signal);
      return rows.filter(
        ({ status }) => status !== 'COMPLETED' && status !== 'CANCELLED',
      );
    },
    enabled: tab === 'ISSUED' && !!issueVehicleId,
    retry: false,
  });
  const returns = useQuery({
    queryKey: [...ledgerKey, part.id, 'outstanding'],
    queryFn: async ({ signal }) =>
      outstandingReturns(
        await allMovements(
          new URLSearchParams({ sparePartId: part.id }),
          signal,
        ),
      ),
    enabled: tab === 'RETURNED',
    retry: false,
  });
  function update(type: MovementType, field: keyof TabState, value: string) {
    setFields((current) => ({
      ...current,
      [type]: {
        ...current[type],
        [field]: value,
        ...(field === 'vehicleId' ? { jobOrderId: undefined } : {}),
      },
    }));
  }
  function error(field: string, type: MovementType) {
    return type === tab ? errors[field] : undefined;
  }
  function text(
    type: MovementType,
    name: string,
    label: string,
    options: {
      optional?: boolean;
      maxLength?: number;
      decimal?: boolean;
      multiline?: boolean;
      placeholder?: string;
    } = {},
  ) {
    const controlId = id + '-' + type + '-' + name;
    const message = error(name, type);
    const isQuantity = name === 'quantity' || name === 'quantityChange';
    const warning = isQuantity
      ? stockLimitWarning(type, part.currentStock, draftQuantities[type] ?? '')
      : undefined;
    const props = {
      id: controlId,
      name: type + '-' + name,
      maxLength: options.maxLength,
      placeholder: options.placeholder,
      'aria-invalid': !!message,
      'aria-describedby': describedBy(controlId, {
        error: message,
        hint: message ? undefined : warning,
      }),
    };
    return (
      <FormField
        id={controlId}
        label={label}
        error={message}
        hint={warning}
        optional={options.optional}
      >
        {options.multiline ? (
          <Textarea {...props} />
        ) : (
          <Input
            {...props}
            {...(isQuantity && {
              value: draftQuantities[type] ?? '',
              onChange: (event) => {
                const { value } = event.currentTarget;
                setDraftQuantities((previous) => ({
                  ...previous,
                  [type]: value,
                }));
              },
            })}
            inputMode={options.decimal ? 'decimal' : undefined}
          />
        )}
      </FormField>
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setFailure('');
    const values = new FormData(event.currentTarget);
    const read = (name: string) => String(values.get(tab + '-' + name) ?? '');
    const state = fields[tab];
    const outstanding = returns.data?.find(
      ({ vehicle }) => vehicle.id === state.vehicleId,
    )?.quantity;
    const result = movementBody(
      tab,
      {
        sparePartId: part.id,
        movementDate: state.date,
        quantity: read('quantity'),
        unitPrice: read('unitPrice'),
        quantityChange: read('quantityChange'),
        reason: read('reason'),
        reference: read('reference'),
        vehicleId: state.vehicleId,
        jobOrderId: state.jobOrderId,
        vendorId: state.vendorId,
      },
      part.currentStock,
      outstanding,
    );
    if (!result.data) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await getBrowserApi().request('/stock-movements', {
        method: 'POST',
        csrfToken,
        headers: { 'Idempotency-Key': key },
        json: result.data,
      });
      void cache.invalidateQueries({ queryKey: partsKey });
      void cache.invalidateQueries({ queryKey: ledgerKey });
      toast.success('Stock movement recorded');
      onDone();
    } catch (cause) {
      setFailure(
        cause instanceof ApiError
          ? cause.message
          : 'Unable to record the movement. Try again.',
      );
      if (cause instanceof ApiError) {
        setErrors(
          Object.fromEntries(
            cause.details.map(({ field, message }) => [field, message]),
          ),
        );
      }
    } finally {
      setPending(false);
    }
  }

  function panel(type: MovementType, children: ReactNode) {
    return (
      <TabsContent
        key={type}
        value={type}
        forceMount
        className="col-start-1 row-start-1 grid content-start gap-4 data-[state=inactive]:invisible"
        // Hidden panels still have a box, so only the shown one is an anchor.
        data-tour={type === tab ? 'movement-fields' : undefined}
      >
        {children}
        <DatePicker
          label="Movement date"
          value={fields[type].date}
          min={EARLIEST_WORK_DAY}
          max={today}
          onChange={(value) => update(type, 'date', value ?? '')}
          error={error('movementDate', type)}
        />
      </TabsContent>
    );
  }

  const outstanding = returns.data?.find(
    ({ vehicle }) => vehicle.id === fields.RETURNED.vehicleId,
  )?.quantity;

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => void save(event)}
      onChange={(event) => setIsTyped(hasTypedChanges(event.currentTarget))}
    >
      <Tabs
        value={tab}
        className="min-h-0 flex-1 gap-0"
        onValueChange={(next) => {
          setTab(next as MovementType);
          setErrors({});
          setFailure('');
        }}
      >
        <TabsList
          aria-label="Movement type"
          className="mx-6 mb-5 shrink-0"
          data-tour="movement-type"
        >
          {types.map((type) => (
            <TabsTrigger key={type} value={type} disabled={pending}>
              {labels[type]}
            </TabsTrigger>
          ))}
        </TabsList>
        <DialogBody className="grid">
          {failure && (
            <Alert variant="destructive" className="col-start-1">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          )}
          <div className="grid">
            {panel(
              'RECEIVED',
              <>
                {text('RECEIVED', 'quantity', 'Quantity', {
                  decimal: true,
                  placeholder: '1',
                })}
                {text('RECEIVED', 'unitPrice', 'Unit price', {
                  decimal: true,
                  placeholder: '0.00',
                })}
                <Combobox
                  label="Vendor"
                  optional
                  value={fields.RECEIVED.vendorId}
                  options={[
                    { value: '', label: 'No vendor' },
                    ...(vendors.data ?? []).map(({ id, name }) => ({
                      value: id,
                      label: name,
                    })),
                  ]}
                  onChange={(value) => update('RECEIVED', 'vendorId', value)}
                  error={
                    error('vendorId', 'RECEIVED') ??
                    (vendors.isError ? 'Unable to load vendors.' : undefined)
                  }
                />
                {text('RECEIVED', 'reference', 'Reference', {
                  optional: true,
                  maxLength: 100,
                  placeholder: 'DR-004512',
                })}
              </>,
            )}
            {panel(
              'ISSUED',
              <>
                <p className="text-sm text-muted-foreground">
                  Available stock: {part.currentStock}
                </p>
                {text('ISSUED', 'quantity', 'Quantity', {
                  decimal: true,
                  placeholder: '1',
                })}
                <Combobox
                  label="Company vehicle"
                  value={fields.ISSUED.vehicleId}
                  options={(vehicles.data ?? []).map(({ id, plateNumber }) => ({
                    value: id,
                    label: plateNumber,
                  }))}
                  onChange={(value) => update('ISSUED', 'vehicleId', value)}
                  error={
                    error('vehicleId', 'ISSUED') ??
                    (vehicles.isError ? 'Unable to load vehicles.' : undefined)
                  }
                />
                {issueVehicleId && (
                  <Combobox
                    label="Job order"
                    optional
                    value={fields.ISSUED.jobOrderId}
                    onChange={(value) => update('ISSUED', 'jobOrderId', value)}
                    options={[
                      { value: '', label: 'No job order' },
                      ...(orders.data ?? []).map(({ id, number }) => ({
                        value: id,
                        label: number,
                      })),
                    ]}
                    error={
                      error('jobOrderId', 'ISSUED') ??
                      (orders.isError
                        ? 'Unable to load job orders.'
                        : undefined)
                    }
                  />
                )}
                {text('ISSUED', 'reference', 'Reference', {
                  optional: true,
                  maxLength: 100,
                  placeholder: 'JO-2026-0042',
                })}
              </>,
            )}
            {panel(
              'RETURNED',
              <>
                <Combobox
                  label="Vehicle"
                  value={fields.RETURNED.vehicleId}
                  hint={
                    outstanding
                      ? 'Outstanding stock: ' + outstanding
                      : 'Only vehicles with stock outstanding are listed.'
                  }
                  options={(returns.data ?? []).map(
                    ({ vehicle, quantity }) => ({
                      value: vehicle.id,
                      label: vehicle.plateNumber + ' · ' + quantity,
                    }),
                  )}
                  onChange={(value) => update('RETURNED', 'vehicleId', value)}
                  error={
                    error('vehicleId', 'RETURNED') ??
                    (returns.isError
                      ? 'Unable to load outstanding stock.'
                      : undefined)
                  }
                />
                {text('RETURNED', 'quantity', 'Quantity', {
                  decimal: true,
                  placeholder: '1',
                })}
                {text('RETURNED', 'reason', 'Reason', {
                  optional: true,
                  multiline: true,
                  maxLength: 500,
                  placeholder: 'Not used, still sealed',
                })}
              </>,
            )}
            {panel(
              'ADJUSTED',
              <>
                <p className="text-sm text-muted-foreground">
                  Available stock: {part.currentStock}
                </p>
                {text('ADJUSTED', 'quantityChange', 'Quantity change', {
                  decimal: true,
                  placeholder: '-2',
                })}
                {text('ADJUSTED', 'reason', 'Reason', {
                  multiline: true,
                  maxLength: 500,
                  placeholder: 'Count after the monthly inventory',
                })}
              </>,
            )}
          </div>
        </DialogBody>
      </Tabs>
      <DialogFooter>
        <CancelButton disabled={pending} onClick={onDone} />
        <Button type="submit" isPending={pending} data-tour="movement-save">
          Save movement
        </Button>
      </DialogFooter>
      <UnsavedChanges when={isChanged} isSaving={pending} />
    </form>
  );
}
