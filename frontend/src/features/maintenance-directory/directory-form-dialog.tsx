'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import {
  CancelButton,
  UnsavedChanges,
} from '@/components/forms/unsaved-changes';
import { describedBy, FormField } from '@/components/forms/form-field';
import { showFormError } from '@/components/forms/form-errors';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TutorialReplayLink } from '@/features/tutorials/take-a-tour';
import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';
import { Tutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { directories, formSchema, formValues, saveBody } from './directory';
import type { Directory, DirectoryRecord, FormValues } from './directory';

function directoryTutorials(
  singular: string,
  usedOn: string,
): Record<'create' | 'edit', TutorialRegistration> {
  const details = {
    target: 'directory-details',
    title: `Enter the ${singular}’s name`,
    body: 'Add a contact number and address if the office calls or visits them.',
  };
  return {
    create: {
      id: `action:${singular}.create`,
      label: `New ${singular}`,
      steps: [
        details,
        {
          target: 'directory-save',
          title: `Add the ${singular}`,
          body: `They can then be picked on ${usedOn}.`,
        },
      ],
    },
    edit: {
      id: `action:${singular}.edit`,
      label: `Edit ${singular}`,
      steps: [
        { ...details, title: `Correct the ${singular}’s details` },
        {
          target: 'directory-active',
          title: `Switch it off to retire the ${singular}`,
          body: 'Past records keep them, but they aren’t offered for new ones. Switch it on to use them again.',
        },
        {
          target: 'directory-save',
          title: 'Save the changes',
          body: 'Cancel leaves them as they were.',
        },
      ],
    },
  };
}

const TUTORIALS: Record<Directory, ReturnType<typeof directoryTutorials>> = {
  vendors: directoryTutorials('vendor', 'spare parts and stock deliveries'),
  mechanics: directoryTutorials('mechanic', 'job orders'),
};

const PLACEHOLDERS = {
  name: 'Mindoro Auto Supply',
  firstName: 'Juan',
  middleName: 'Santos',
  lastName: 'Dela Cruz',
  contactNumber: '09171234567',
} as const;

const fields = [
  'name',
  'firstName',
  'middleName',
  'lastName',
  'contactNumber',
  'address',
  'isActive',
] as const;

export function DirectoryFormDialog({
  directory,
  record,
  csrfToken,
  onClose,
  onSaved,
  returnFocus,
}: {
  directory: Directory;
  record: DirectoryRecord | null;
  csrfToken: string;
  onClose: () => void;
  onSaved: () => void;
  returnFocus: () => void;
}) {
  const { singular } = directories[directory];
  const tutorial = TUTORIALS[directory][record ? 'edit' : 'create'];
  const prefix = useId();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema(directory)),
    defaultValues: formValues(record ?? undefined),
  });
  const { errors, isSubmitting, isDirty, dirtyFields } = form.formState;

  async function save(values: FormValues) {
    const json = saveBody(directory, values, record ? dirtyFields : undefined);
    if (record && !Object.keys(json).length) {
      onClose();
      return;
    }
    try {
      const path =
        '/' + directory + (record ? '/' + encodeURIComponent(record.id) : '');
      await getBrowserApi().request(path, {
        method: record ? 'PATCH' : 'POST',
        csrfToken,
        json,
      });
      toast.success(
        record
          ? 'Changes saved'
          : directory === 'vendors'
            ? 'Vendor added'
            : 'Mechanic added',
      );
      onSaved();
    } catch (error) {
      form.setError('root.server', {
        message:
          error instanceof ApiError
            ? error.message
            : 'Unable to save. Please try again.',
      });
      showFormError(error, fields, form.setError);
    }
  }

  function input(
    field: Exclude<(typeof fields)[number], 'isActive' | 'address'>,
    label: string,
    optional = false,
  ) {
    const id = prefix + '-' + field;
    const error = errors[field]?.message;
    const hint =
      field === 'contactNumber'
        ? '09XXXXXXXXX or +639XXXXXXXXX'
        : field === 'name'
          ? 'Use 150 characters or fewer.'
          : 'Use 100 characters or fewer.';
    return (
      <FormField
        id={id}
        label={label}
        optional={optional}
        error={error}
        hint={hint}
      >
        <Input
          id={id}
          type={field === 'contactNumber' ? 'tel' : 'text'}
          placeholder={PLACEHOLDERS[field]}
          aria-invalid={!!error}
          aria-describedby={describedBy(id, {
            error,
            hint: error ? undefined : hint,
          })}
          {...form.register(field)}
        />
      </FormField>
    );
  }

  const addressId = prefix + '-address';
  const activeId = prefix + '-active';

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <DialogContent
        onPointerDownOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <Tutorial {...tutorial} />
        <DialogHeader>
          <DialogTitle>
            {record ? 'Edit ' : 'New '}
            {singular}
          </DialogTitle>
          <DialogDescription>
            {record ? 'Update' : 'Enter'} the {singular}&apos;s details.
          </DialogDescription>
          <TutorialReplayLink id={tutorial.id} className="-ml-3 self-start" />
        </DialogHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => void form.handleSubmit(save)(event)}
        >
          <DialogBody>
            {errors.root?.server?.message && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>
                  {errors.root.server.message}
                </AlertDescription>
              </Alert>
            )}
            <div className="grid gap-4" data-tour="directory-details">
              {directory === 'vendors' ? (
                input('name', 'Name')
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {input('firstName', 'First name')}
                  {input('lastName', 'Last name')}
                  {input('middleName', 'Middle name', true)}
                </div>
              )}
              {input('contactNumber', 'Contact number', true)}
            </div>
            <FormField
              id={addressId}
              label="Address"
              hint="Use 255 characters or fewer."
              optional
              error={errors.address?.message}
            >
              <Textarea
                id={addressId}
                placeholder="J.P. Rizal St., Calapan City, Oriental Mindoro"
                aria-invalid={!!errors.address}
                aria-describedby={describedBy(addressId, {
                  error: errors.address?.message,
                  hint: errors.address
                    ? undefined
                    : 'Use 255 characters or fewer.',
                })}
                {...form.register('address')}
              />
            </FormField>
            {record && (
              <FormField id={activeId} label="Active">
                <Controller
                  control={form.control}
                  name="isActive"
                  render={({ field }) => (
                    <Switch
                      data-tour="directory-active"
                      id={activeId}
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  )}
                />
              </FormField>
            )}
          </DialogBody>
          <DialogFooter>
            <CancelButton disabled={isSubmitting} onClick={onClose} />
            <Button
              type="submit"
              isPending={isSubmitting}
              data-tour="directory-save"
            >
              {record ? 'Save changes' : 'Add ' + singular}
            </Button>
          </DialogFooter>
          <UnsavedChanges when={isDirty} isSaving={isSubmitting} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
