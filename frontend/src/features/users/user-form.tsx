'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { Combobox } from '@/components/forms/combobox';
import { showFormError } from '@/components/forms/form-errors';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { roleLabels } from '@/features/auth/session';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import {
  listDepartments,
  userKeys,
  userRoles,
  usersPath,
  userUrl,
} from './api';
import type { UserAccount } from './api';
import {
  createUserFormSchema,
  generateTemporaryPassword,
  userFormSchema,
} from './schemas';
import type { UserFormValues } from './schemas';

const textFields = [
  ['username', 'Username'],
  ['firstName', 'First name'],
  ['middleName', 'Middle name'],
  ['lastName', 'Last name'],
  ['jobTitle', 'Job title'],
] as const;

function defaults(user?: UserAccount): UserFormValues {
  return {
    username: user?.username ?? '',
    firstName: user?.firstName ?? '',
    middleName: user?.middleName ?? '',
    lastName: user?.lastName ?? '',
    jobTitle: user?.jobTitle ?? '',
    departmentId: user?.department?.id ?? '',
    role: user?.role ?? 'VIEWER',
    canApproveJobOrders: user?.canApproveJobOrders ?? false,
    temporaryPassword: '',
  };
}

function payload(
  values: UserFormValues,
  dirtyFields?: Partial<Record<keyof UserFormValues, boolean>>,
): Record<string, unknown> {
  const { temporaryPassword, ...fields } = values;
  const normalized = {
    ...fields,
    middleName: fields.middleName || null,
    jobTitle: fields.jobTitle || null,
    departmentId: fields.departmentId || null,
    canApproveJobOrders: fields.role !== 'DRIVER' && fields.canApproveJobOrders,
  };
  if (!dirtyFields) return { ...normalized, temporaryPassword };
  return Object.fromEntries(
    Object.entries(normalized).filter(
      ([key]) => dirtyFields[key as keyof UserFormValues],
    ),
  );
}

/**
 * Create or edit form. In a Dialog (`layout="dialog"`) the parent owns what
 * happens after a save (`onSaved`) and on Cancel (`onCancel`).
 */
export function UserForm({
  user,
  actorId,
  csrfToken,
  layout = 'page',
  onSaved,
  onCancel,
}: {
  user?: UserAccount;
  actorId: string;
  csrfToken: string;
  layout?: 'page' | 'dialog';
  onSaved?: (saved: UserAccount, temporaryPassword?: string) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [errorMessage, setErrorMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const form = useForm<UserFormValues>({
    resolver: zodResolver(user ? userFormSchema : createUserFormSchema),
    defaultValues: defaults(user),
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;
  const role = useWatch({ control: form.control, name: 'role' });
  const departments = useQuery({
    queryKey: userKeys.departments,
    queryFn: ({ signal }) => listDepartments(signal),
    retry: false,
  });
  const departmentOptions = [
    { value: '', label: 'No department' },
    ...(departments.data ?? []).map(({ id, name }) => ({
      value: id,
      label: name,
    })),
  ];
  if (
    user?.department &&
    !departmentOptions.some(({ value }) => value === user.department?.id)
  )
    departmentOptions.push({
      value: user.department.id,
      label: user.department.name,
    });

  async function submit(values: UserFormValues): Promise<void> {
    setErrorMessage('');
    const json = payload(values, user ? dirtyFields : undefined);
    if (user && Object.keys(json).length === 0) return;
    try {
      const saved = await getBrowserApi().request<UserAccount>(
        user ? userUrl(user.id) : '/users',
        {
          method: user ? 'PATCH' : 'POST',
          csrfToken,
          json,
        },
      );
      queryClient.setQueryData(userKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: userKeys.lists });
      form.reset(defaults(saved));
      setShowPassword(false);
      toast.success(user ? 'Changes saved' : 'User created');
      onSaved?.(saved, user ? undefined : values.temporaryPassword);
      if (saved.id === actorId) router.refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'CONFLICT') {
          form.setError(
            'username',
            { type: 'server', message: error.message },
            { shouldFocus: true },
          );
          return;
        }
        if (!error.details.length) {
          setErrorMessage(error.message);
          return;
        }
      }
      showFormError(
        error,
        Object.keys(userFormSchema.shape) as (keyof UserFormValues)[],
        form.setError,
      );
    }
  }

  return (
    <form
      method="post"
      className={cn('space-y-5', layout === 'page' && 'max-w-3xl')}
      onSubmit={form.handleSubmit(submit)}
      noValidate
    >
      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      <fieldset
        disabled={isSubmitting}
        className={cn(
          'min-w-0 space-y-5',
          layout === 'page' &&
            'rounded-xl border bg-card p-4 shadow-surface sm:p-6',
        )}
      >
        <legend className="sr-only">Account details</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {textFields.map(([name, label]) => (
            <div className="space-y-1.5" key={name}>
              <Label htmlFor={name}>{label}</Label>
              <Input
                id={name}
                autoComplete="off"
                {...form.register(name)}
                aria-invalid={!!errors[name]}
                aria-describedby={errors[name] ? name + '-error' : undefined}
              />
              <FieldError
                id={name + '-error'}
                message={errors[name]?.message}
              />
            </div>
          ))}
          <Controller
            name="departmentId"
            control={form.control}
            render={({ field }) => (
              <div className="space-y-2">
                <Combobox
                  label="Department"
                  options={departmentOptions}
                  value={field.value}
                  onChange={field.onChange}
                  disabled={departments.isPending || departments.isError}
                  error={errors.departmentId?.message}
                />
                {departments.isPending && (
                  <p role="status" className="text-sm text-muted-foreground">
                    Loading departments…
                  </p>
                )}
                {departments.isError && (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm text-muted-foreground">
                      Departments could not be loaded.
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void departments.refetch()}
                    >
                      Retry departments
                    </Button>
                  </div>
                )}
              </div>
            )}
          />
        </div>
        <div className="grid gap-4 border-t pt-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="user-role">Role</Label>
            <Controller
              name="role"
              control={form.control}
              render={({ field }) => (
                <Select
                  name={field.name}
                  value={field.value}
                  disabled={isSubmitting}
                  onValueChange={(value) => {
                    field.onChange(value);
                    if (value === 'DRIVER')
                      form.setValue('canApproveJobOrders', false, {
                        shouldDirty: true,
                      });
                  }}
                >
                  <SelectTrigger
                    id="user-role"
                    ref={field.ref}
                    onBlur={field.onBlur}
                    className="w-full"
                    aria-invalid={!!errors.role}
                    aria-describedby={errors.role ? 'role-error' : undefined}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {userRoles.map((option) => (
                      <SelectItem key={option} value={option}>
                        {roleLabels[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            <FieldError id="role-error" message={errors.role?.message} />
          </div>
          <div className="flex flex-col justify-end gap-1.5">
            <div className="flex min-h-9 items-center gap-2">
              <Controller
                name="canApproveJobOrders"
                control={form.control}
                render={({ field }) => (
                  <Switch
                    id="user-approval"
                    name={field.name}
                    ref={field.ref}
                    onBlur={field.onBlur}
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={isSubmitting || role === 'DRIVER'}
                    aria-invalid={!!errors.canApproveJobOrders}
                    aria-describedby={
                      errors.canApproveJobOrders ? 'approval-error' : undefined
                    }
                  />
                )}
              />
              <Label htmlFor="user-approval">Can approve job orders</Label>
            </div>
            <FieldError
              id="approval-error"
              message={errors.canApproveJobOrders?.message}
            />
          </div>
        </div>
        {!user && (
          <div className="space-y-1.5 border-t pt-5">
            <Label htmlFor="temporaryPassword">Temporary password</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="temporaryPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                className="min-w-40 flex-1"
                {...form.register('temporaryPassword')}
                aria-invalid={!!errors.temporaryPassword}
                aria-describedby={
                  errors.temporaryPassword
                    ? 'temporaryPassword-error'
                    : undefined
                }
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? 'Hide' : 'Show'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  form.setValue(
                    'temporaryPassword',
                    generateTemporaryPassword(form.getValues('username')),
                    { shouldValidate: true },
                  );
                  setShowPassword(true);
                }}
              >
                Generate
              </Button>
            </div>
            <FieldError
              id="temporaryPassword-error"
              message={errors.temporaryPassword?.message}
            />
          </div>
        )}
      </fieldset>
      <div
        className={cn(
          'flex flex-wrap gap-2',
          layout === 'dialog' && 'flex-row-reverse justify-start',
        )}
      >
        <Button type="submit" isPending={isSubmitting}>
          {user ? 'Save changes' : 'Create user'}
        </Button>
        {onCancel ? (
          <Button variant="outline" disabled={isSubmitting} onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          <Button asChild variant="outline">
            <Link href={usersPath}>Cancel</Link>
          </Button>
        )}
      </div>
    </form>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    message && (
      <p id={id} role="alert" className="text-sm text-destructive">
        {message}
      </p>
    )
  );
}
