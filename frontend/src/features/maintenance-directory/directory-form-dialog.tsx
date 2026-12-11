'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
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
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { directories, formSchema, formValues, saveBody } from './directory';
import type { Directory, DirectoryRecord, FormValues } from './directory';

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
  const prefix = useId();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema(directory)),
    defaultValues: formValues(record ?? undefined),
  });
  const { errors, isSubmitting } = form.formState;

  async function save(values: FormValues) {
    try {
      const path =
        '/' + directory + (record ? '/' + encodeURIComponent(record.id) : '');
      await getBrowserApi().request(path, {
        method: record ? 'PATCH' : 'POST',
        csrfToken,
        json: saveBody(directory, values, !!record),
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
      field === 'contactNumber' ? '09XXXXXXXXX or +639XXXXXXXXX' : undefined;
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
        <DialogHeader>
          <DialogTitle>
            {record ? 'Edit ' : 'New '}
            {singular}
          </DialogTitle>
          <DialogDescription>
            {record ? 'Update' : 'Enter'} the {singular}&apos;s details.
          </DialogDescription>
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
            <FormField
              id={addressId}
              label="Address"
              optional
              error={errors.address?.message}
            >
              <Textarea
                id={addressId}
                placeholder="J.P. Rizal St., Calapan City, Oriental Mindoro"
                aria-invalid={!!errors.address}
                aria-describedby={describedBy(addressId, {
                  error: errors.address?.message,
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
            <Button variant="outline" disabled={isSubmitting} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" isPending={isSubmitting}>
              {record ? 'Save changes' : 'Add ' + singular}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
