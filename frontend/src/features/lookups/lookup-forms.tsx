'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { showFormError } from '@/components/forms/form-errors';
import { describedBy, FieldError } from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { getBrowserApi } from '@/lib/api-client';
import { lookupKeys, lookupUrl } from './api';
import type { LookupType, LookupValue } from './api';
import { lookupNameSchema } from './schemas';
import type { LookupNameValues } from './schemas';

/** Saves a change to one value and refreshes every list and picker. */
export function useSaveLookup(csrfToken: string) {
  const queryClient = useQueryClient();
  return async (
    id: string,
    json: Partial<Pick<LookupValue, 'name' | 'sortOrder' | 'isActive'>>,
  ): Promise<LookupValue> => {
    const saved = await getBrowserApi().request<LookupValue>(lookupUrl(id), {
      method: 'PATCH',
      json,
      csrfToken,
    });
    await queryClient.invalidateQueries({ queryKey: lookupKeys.all });
    return saved;
  };
}

function NameInput({
  id,
  label,
  form,
}: {
  id: string;
  label: string;
  form: ReturnType<typeof useForm<LookupNameValues>>;
}) {
  const error = form.formState.errors.name?.message;
  return (
    <div className="min-w-0 flex-1 space-y-1">
      <Input
        id={id}
        aria-label={label}
        placeholder={label.startsWith('New ') ? label : undefined}
        maxLength={100}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy(id, { error })}
        className="h-9 sm:h-9"
        {...form.register('name')}
      />
      <FieldError id={id + '-error'} message={error} />
    </div>
  );
}

/** The add row under a list: a name field and an Add button. */
export function AddLookupForm({
  type,
  typeLabel,
  csrfToken,
}: {
  type: LookupType;
  typeLabel: string;
  csrfToken: string;
}) {
  const queryClient = useQueryClient();
  const form = useForm<LookupNameValues>({
    resolver: zodResolver(lookupNameSchema),
    defaultValues: { name: '' },
  });

  async function submit({ name }: LookupNameValues): Promise<void> {
    try {
      await getBrowserApi().request<LookupValue>('/lookups', {
        method: 'POST',
        json: { type, name },
        csrfToken,
      });
      form.reset();
      await queryClient.invalidateQueries({ queryKey: lookupKeys.all });
      toast.success(name + ' added');
    } catch (error) {
      showFormError(error, ['name'], form.setError);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      data-tour="lookups-add"
      className="flex items-start gap-2 sm:max-w-md"
    >
      <NameInput
        id={'new-' + type}
        label={'New ' + typeLabel.toLowerCase()}
        form={form}
      />
      <Button
        type="submit"
        variant="secondary"
        disabled={form.formState.isSubmitting}
      >
        {form.formState.isSubmitting && <Spinner />}
        Add
      </Button>
    </form>
  );
}

/** Inline rename inside a table row, with Save and Cancel. */
export function RenameLookupForm({
  value,
  onSave,
  onDone,
}: {
  value: LookupValue;
  onSave: ReturnType<typeof useSaveLookup>;
  onDone: () => void;
}) {
  const form = useForm<LookupNameValues>({
    resolver: zodResolver(lookupNameSchema),
    defaultValues: { name: value.name },
  });

  async function submit({ name }: LookupNameValues): Promise<void> {
    if (name === value.name) return onDone();
    try {
      await onSave(value.id, { name });
      toast.success('Renamed to ' + name);
      onDone();
    } catch (error) {
      showFormError(error, ['name'], form.setError);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
      className="flex items-start gap-2 py-1"
    >
      <NameInput
        id={'rename-' + value.id}
        label={'Name for ' + value.name}
        form={form}
      />
      <Button type="submit" size="sm" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting && <Spinner />}
        Save
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={onDone}>
        Cancel
      </Button>
    </form>
  );
}
