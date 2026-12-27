'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { Combobox } from '@/components/forms/combobox';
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
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import {
  allOptions,
  conditions,
  partPath,
  partsKey,
  partsPath,
  sources,
  units,
} from './api';
import type { SparePart } from './api';

const SAVE_STEP = {
  target: 'part-save',
  title: 'Save the part',
  body: 'Stock starts at zero. Record a movement to receive the first delivery.',
};

const CREATE_TUTORIAL: TutorialRegistration = {
  id: 'action:spare-part.create',
  label: 'New spare part',
  steps: [
    {
      target: 'part-name',
      title: 'Name the part',
      body: 'Use the name the motorpool searches for, with the vehicle it fits.',
    },
    {
      target: 'part-stock-rules',
      title: 'Set the unit and minimum stock',
      body: 'The part shows as Low stock when stock on hand falls to the minimum.',
    },
    { ...SAVE_STEP, title: 'Add the spare part' },
  ],
};

const EDIT_TUTORIAL: TutorialRegistration = {
  id: 'action:spare-part.edit',
  label: 'Edit spare part',
  steps: [
    {
      target: 'part-name',
      title: 'Correct the catalog details',
      body: 'Stock on hand isn’t edited here. It changes only through movements.',
    },
    {
      target: 'part-active',
      title: 'Switch it off to retire the part',
      body: 'An inactive part keeps its ledger but can’t record new movements. Switch it on to use it again.',
    },
    {
      target: 'part-save',
      title: 'Save the changes',
      body: 'Cancel leaves the part as it was.',
    },
  ],
};

/** Browsers may turn a textarea's line breaks into CRLF, or saved ones into LF. */
function cleanText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

function savedValues(part: SparePart): Record<string, unknown> {
  return {
    name: cleanText(part.name),
    unit: part.unit,
    source: part.source,
    condition: part.condition,
    minimumStock: part.minimumStock,
    defaultVendorId: part.defaultVendor?.id ?? null,
    remarks: cleanText(part.remarks) || null,
    isActive: part.isActive,
  };
}

export function PartDialog({
  part,
  csrfToken,
  close,
  returnFocus,
}: {
  part?: SparePart;
  csrfToken: string;
  close: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const cache = useQueryClient();
  const [unit, setUnit] = useState<string>(part?.unit ?? '');
  const [source, setSource] = useState<string>(part?.source ?? '');
  const [condition, setCondition] = useState<string>(part?.condition ?? '');
  const [vendor, setVendor] = useState(part?.defaultVendor?.id ?? '');
  const tutorial = part ? EDIT_TUTORIAL : CREATE_TUTORIAL;
  const [active, setActive] = useState(part?.isActive ?? true);
  // The part as opened: a refetch behind the dialog must not make untouched fields look edited.
  const [opened] = useState(() => part && savedValues(part));
  const [isTyped, setIsTyped] = useState(false);
  const isChanged =
    isTyped ||
    unit !== (opened?.unit ?? '') ||
    source !== (opened?.source ?? '') ||
    condition !== (opened?.condition ?? '') ||
    vendor !== (opened?.defaultVendorId ?? '') ||
    active !== (opened?.isActive ?? true);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const vendors = useQuery({
    queryKey: [...partsKey, 'vendor-options'],
    queryFn: ({ signal }) =>
      allOptions<{ id: string; name: string }>(
        '/vendors',
        { isActive: 'true' },
        signal,
      ),
    retry: false,
  });
  const options = [
    { value: '', label: 'No vendor' },
    ...(vendors.data ?? []).map(({ id, name }) => ({ value: id, label: name })),
  ];
  if (
    part?.defaultVendor &&
    !options.some(({ value }) => value === part.defaultVendor?.id)
  ) {
    options.push({
      value: part.defaultVendor.id,
      label: part.defaultVendor.name,
    });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const name = cleanText(form.get('name'));
    const minimumStock =
      String(form.get('minimumStock') ?? '').trim() || '0.00';
    const remarks = cleanText(form.get('remarks'));
    const issues: Record<string, string> = {};
    if (!name) issues.name = 'Enter the part name.';
    if (!unit) issues.unit = 'Choose a unit.';
    if (!source) issues.source = 'Choose a source.';
    if (!condition) issues.condition = 'Choose a condition.';
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(minimumStock))
      issues.minimumStock =
        'Enter nonnegative stock with up to two decimal places.';
    setErrors(issues);
    setFailure('');
    if (Object.keys(issues).length) return;
    const values = {
      name,
      unit,
      source,
      condition,
      minimumStock,
      defaultVendorId: vendor || null,
      remarks: remarks || null,
    };
    const json = opened
      ? Object.fromEntries(
          Object.entries({ ...values, isActive: active }).filter(
            ([key, value]) => value !== opened[key],
          ),
        )
      : values;
    if (opened && !Object.keys(json).length) {
      close();
      return;
    }
    setPending(true);
    try {
      await getBrowserApi().request(part ? partPath(part.id) : partsPath, {
        method: part ? 'PATCH' : 'POST',
        csrfToken,
        json,
      });
      void cache.invalidateQueries({ queryKey: partsKey });
      toast.success(part ? 'Changes saved' : 'Spare part added');
      close();
    } catch (cause) {
      setFailure(
        cause instanceof ApiError
          ? cause.message
          : 'Unable to save. Try again.',
      );
      if (cause instanceof ApiError)
        setErrors(
          Object.fromEntries(
            cause.details.map(({ field, message }) => [field, message]),
          ),
        );
    } finally {
      setPending(false);
    }
  }
  function select(
    field: string,
    label: string,
    values: Record<string, string>,
    value: string,
    onChange: (value: string) => void,
  ) {
    const control = id + '-' + field;
    return (
      <FormField id={control} label={label} error={errors[field]}>
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger
            id={control}
            className="w-full"
            aria-invalid={!!errors[field]}
            aria-describedby={describedBy(control, { error: errors[field] })}
          >
            <SelectValue placeholder={'Choose a ' + label.toLowerCase()} />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(values).map(([key, text]) => (
              <SelectItem key={key} value={key}>
                {text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <DialogContent
        size="lg"
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <Tutorial {...tutorial} />
        <DialogHeader>
          <DialogTitle>
            {part ? 'Edit spare part' : 'New spare part'}
          </DialogTitle>
          <DialogDescription>
            {part
              ? 'Update the catalog details.'
              : 'Add a part to the catalog.'}
          </DialogDescription>
          <TutorialReplayLink id={tutorial.id} className="-ml-3 self-start" />
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => void save(event)}
          onChange={(event) =>
            setIsTyped(
              [
                ...event.currentTarget.querySelectorAll<
                  HTMLInputElement | HTMLTextAreaElement
                >('[name]'),
              ].some(
                ({ value, defaultValue }) =>
                  cleanText(value) !== cleanText(defaultValue),
              ),
            )
          }
        >
          <DialogBody>
            {failure && (
              <Alert variant="destructive">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            )}
            <FormField id={id + '-name'} label="Name" error={errors.name}>
              <Input
                data-tour="part-name"
                id={id + '-name'}
                name="name"
                maxLength={150}
                placeholder="Brake pads, front (Hilux)"
                defaultValue={part?.name}
                aria-invalid={!!errors.name}
                aria-describedby={describedBy(id + '-name', {
                  error: errors.name,
                })}
              />
            </FormField>
            <div
              className="grid gap-4 sm:grid-cols-2"
              data-tour="part-stock-rules"
            >
              {select('unit', 'Unit', units, unit, setUnit)}
              {select('source', 'Source', sources, source, setSource)}
              {select(
                'condition',
                'Condition',
                conditions,
                condition,
                setCondition,
              )}
              <FormField
                id={id + '-minimum'}
                label="Minimum stock"
                error={errors.minimumStock}
              >
                <Input
                  id={id + '-minimum'}
                  name="minimumStock"
                  inputMode="decimal"
                  placeholder="4"
                  defaultValue={part?.minimumStock ?? '0.00'}
                  aria-invalid={!!errors.minimumStock}
                  aria-describedby={describedBy(id + '-minimum', {
                    error: errors.minimumStock,
                  })}
                />
              </FormField>
            </div>
            <Combobox
              label="Default vendor"
              optional
              options={options}
              value={vendor}
              onChange={setVendor}
              error={
                errors.defaultVendorId ??
                (vendors.isError ? 'Unable to load vendors.' : undefined)
              }
            />
            <FormField id={id + '-remarks'} label="Remarks" optional>
              <Textarea
                id={id + '-remarks'}
                name="remarks"
                maxLength={2000}
                placeholder="Fits 2018 to 2024 Hilux"
                defaultValue={part?.remarks ?? ''}
              />
            </FormField>
            {part && (
              <FormField id={id + '-active'} label="Active">
                <Switch
                  data-tour="part-active"
                  id={id + '-active'}
                  checked={active}
                  onCheckedChange={setActive}
                />
              </FormField>
            )}
          </DialogBody>
          <DialogFooter>
            <CancelButton disabled={pending} onClick={close} />
            <Button type="submit" isPending={pending} data-tour="part-save">
              {part ? 'Save changes' : 'Add spare part'}
            </Button>
          </DialogFooter>
          <UnsavedChanges when={isChanged && !pending} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
