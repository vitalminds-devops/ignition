'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { showFormError } from '@/components/forms/form-errors';
import { describedBy, FieldError } from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { getBrowserApi } from '@/lib/api-client';
import { askBeforeLeaving, LeaveScope } from '@/lib/unsaved-changes';
import { lookupKeys, lookupUrl } from './api';
import type { LookupType, LookupValue } from './api';
import { lookupNameSchema } from './schemas';
import type { LookupNameValues } from './schemas';

/** Saves a change to one value and refreshes every list and picker. */
/** Stable, so the lookup table's memoized columns keep their rows mounted. */
export function useSaveLookup(csrfToken: string) {
  const queryClient = useQueryClient();
  return useCallback(
    async (
      id: string,
      json: Partial<Pick<LookupValue, 'name' | 'sortOrder' | 'isActive'>>,
      onSaved?: () => void,
    ): Promise<LookupValue> => {
      const saved = await getBrowserApi().request<LookupValue>(lookupUrl(id), {
        method: 'PATCH',
        json,
        csrfToken,
      });
      onSaved?.();
      await queryClient.invalidateQueries({ queryKey: lookupKeys.all });
      return saved;
    },
    [queryClient, csrfToken],
  );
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
      <UnsavedChanges when={form.formState.isDirty} />
    </form>
  );
}

const RENAME_TUTORIAL: TutorialRegistration = {
  id: 'action:lookup.rename',
  label: 'Rename value',
  steps: [
    {
      target: 'lookup-rename',
      title: 'Type the new name',
      body: 'Records that use this value show the new name.',
    },
    {
      target: 'lookup-rename-save',
      title: 'Save the name',
      body: 'Cancel or Esc keeps the old name.',
    },
  ],
};

/** Its own scope: leaving a rename must not ask about the Add form on the page. One is open at a time. */
export const RENAME_SCOPE = 'lookup-rename';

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
  const [isSaved, setIsSaved] = useState(false);
  useTutorial(RENAME_TUTORIAL);

  async function submit({ name }: LookupNameValues): Promise<void> {
    if (name === value.name) return onDone();
    try {
      await onSave(value.id, { name }, () => setIsSaved(true));
      toast.success('Renamed to ' + name);
      onDone();
    } catch (error) {
      showFormError(error, ['name'], form.setError);
    }
  }

  return (
    <LeaveScope value={RENAME_SCOPE}>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') askBeforeLeaving(onDone, RENAME_SCOPE);
        }}
        className="flex items-start gap-2 py-1"
        data-tour="lookup-rename"
      >
        <NameInput
          id={'rename-' + value.id}
          label={'Name for ' + value.name}
          form={form}
        />
        <Button
          type="submit"
          size="sm"
          disabled={form.formState.isSubmitting}
          data-tour="lookup-rename-save"
        >
          {form.formState.isSubmitting && <Spinner />}
          Save
        </Button>
        <CancelButton size="sm" onClick={onDone} />
      </form>
      {/* Outside the form, so Escape in the question doesn't reach onKeyDown. */}
      <UnsavedChanges when={form.formState.isDirty && !isSaved} />
    </LeaveScope>
  );
}
