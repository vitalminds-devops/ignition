'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';
import { toast } from 'sonner';
import { Combobox } from '@/components/forms/combobox';
import { showFormError } from '@/components/forms/form-errors';
import {
  describedBy,
  FormField,
  FormSection,
  SwitchField,
} from '@/components/forms/form-field';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogBody, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { roleLabels } from '@/features/auth/session';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { driverKeys, driverName, listDrivers } from '@/features/drivers/api';
import { lookupKeys, listActiveLookups } from '@/features/lookups/api';
import { userKeys, userRoles, userUrl } from './api';
import type { UserAccount } from './api';
import {
  createUserFormSchema,
  editUserFormSchema,
  generateTemporaryPassword,
  userFormSchema,
} from './schemas';
import type { UserFormValues } from './schemas';

type Form = UseFormReturn<UserFormValues>;
type TextFieldName =
  'username' | 'email' | 'firstName' | 'middleName' | 'lastName' | 'jobTitle';

// shortcut: the picker loads the first 100 active drivers, like the assignment picker; add server search past that.
const DRIVER_PICKER_QUERY = 'isActive=true&pageSize=100';

const PLACEHOLDERS: Record<TextFieldName, string> = {
  username: 'jdelacruz',
  email: 'jdelacruz@example.com',
  firstName: 'Juan',
  middleName: 'Santos',
  lastName: 'Dela Cruz',
  jobTitle: 'Fleet Officer',
};

function defaults(user?: UserAccount): UserFormValues {
  return {
    username: user?.username ?? '',
    firstName: user?.firstName ?? '',
    middleName: user?.middleName ?? '',
    lastName: user?.lastName ?? '',
    jobTitle: user?.jobTitle ?? '',
    email: user?.email ?? '',
    departmentId: user?.department?.id ?? '',
    role: user?.role ?? 'VIEWER',
    canApproveJobOrders: user?.canApproveJobOrders ?? false,
    driverId: user?.driver?.id ?? '',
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
    email: fields.email || null,
    departmentId: fields.departmentId || null,
    canApproveJobOrders: fields.role !== 'DRIVER' && fields.canApproveJobOrders,
    driverId: (fields.role === 'DRIVER' && fields.driverId) || null,
  };
  if (!dirtyFields) return { ...normalized, temporaryPassword };
  return Object.fromEntries(
    Object.entries(normalized).filter(
      ([key]) => dirtyFields[key as keyof UserFormValues],
    ),
  );
}

/**
 * Create or edit form for the Add and Edit user Dialogs, grouped into Person,
 * Sign-in, and Access sections. It renders DialogBody and DialogFooter itself;
 * the parent owns what happens after a save (`onSaved`) and on `onCancel`.
 */
export function UserForm({
  user,
  actorId,
  csrfToken,
  onSaved,
  onCancel,
}: {
  user?: UserAccount;
  actorId: string;
  csrfToken: string;
  onSaved?: (saved: UserAccount, temporaryPassword?: string) => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [errorMessage, setErrorMessage] = useState('');
  const form = useForm<UserFormValues>({
    resolver: zodResolver(user ? editUserFormSchema : createUserFormSchema),
    defaultValues: defaults(user),
  });
  const { isSubmitting, dirtyFields } = form.formState;

  async function submit(values: UserFormValues): Promise<void> {
    setErrorMessage('');
    const json = payload(values, user ? dirtyFields : undefined);
    if (user && Object.keys(json).length === 0) return;
    try {
      const saved = await getBrowserApi().request<UserAccount>(
        user ? userUrl(user.id) : '/users',
        { method: user ? 'PATCH' : 'POST', csrfToken, json },
      );
      queryClient.setQueryData(userKeys.detail(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: userKeys.lists });
      form.reset(defaults(saved));
      toast.success(user ? 'Changes saved' : 'User created');
      onSaved?.(saved, user ? undefined : values.temporaryPassword);
      if (saved.id === actorId) router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CONFLICT') {
        // A taken email names its field; a taken username doesn't.
        const field = error.details.some(({ field }) => field === 'email')
          ? 'email'
          : 'username';
        form.setError(
          field,
          { type: 'server', message: error.message },
          { shouldFocus: true },
        );
        return;
      }
      if (error instanceof ApiError && !error.details.length) {
        setErrorMessage(error.message);
        return;
      }
      showFormError(
        error,
        Object.keys(userFormSchema.shape) as (keyof UserFormValues)[],
        form.setError,
      );
    }
  }

  const fields = (
    <>
      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      <fieldset disabled={isSubmitting} className="grid min-w-0 gap-8">
        <legend className="sr-only">Account details</legend>
        <PersonSection form={form} user={user} />
        <SignInSection form={form} isNew={!user} />
        <AccessSection form={form} user={user} />
      </fieldset>
    </>
  );
  return (
    <form
      method="post"
      onSubmit={form.handleSubmit(submit)}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <DialogBody>{fields}</DialogBody>
      <DialogFooter>
        <Button variant="outline" disabled={isSubmitting} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" isPending={isSubmitting}>
          {user ? 'Save changes' : 'Create user'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function TextField({
  form,
  name,
  label,
  optional,
  hint,
}: {
  form: Form;
  name: TextFieldName;
  label: string;
  optional?: boolean;
  hint?: ReactNode;
}) {
  const error = form.formState.errors[name]?.message;
  return (
    <FormField
      id={name}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
    >
      <Input
        id={name}
        autoComplete="off"
        placeholder={PLACEHOLDERS[name]}
        {...form.register(name)}
        aria-invalid={!!error}
        aria-describedby={describedBy(name, { hint, error })}
      />
    </FormField>
  );
}

function PersonSection({ form, user }: { form: Form; user?: UserAccount }) {
  const departments = useQuery({
    queryKey: lookupKeys.list('DEPARTMENT', true),
    queryFn: ({ signal }) => listActiveLookups('DEPARTMENT', signal),
    retry: false,
  });
  const options = [
    { value: '', label: 'No department' },
    ...(departments.data ?? []).map(({ id, name }) => ({
      value: id,
      label: name,
    })),
  ];
  const current = user?.department;
  if (current && !options.some(({ value }) => value === current.id))
    options.push({ value: current.id, label: current.name });

  return (
    <FormSection title="Person">
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField form={form} name="firstName" label="First name" />
        <TextField form={form} name="middleName" label="Middle name" optional />
        <TextField form={form} name="lastName" label="Last name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField form={form} name="jobTitle" label="Job title" optional />
        <Controller
          name="departmentId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Combobox
              label="Department"
              optional
              options={options}
              value={field.value}
              onChange={field.onChange}
              disabled={departments.isPending || departments.isError}
              error={fieldState.error?.message}
              hint={
                <DepartmentStatus
                  isPending={departments.isPending}
                  isError={departments.isError}
                  retry={() => void departments.refetch()}
                />
              }
            />
          )}
        />
      </div>
    </FormSection>
  );
}

function DepartmentStatus({
  isPending,
  isError,
  retry,
}: {
  isPending: boolean;
  isError: boolean;
  retry: () => void;
}) {
  if (isPending)
    return (
      <span role="status" className="inline-flex items-center gap-1.5">
        <Spinner aria-hidden className="size-3.5" /> Loading departments…
      </span>
    );
  if (!isError) return null;
  return (
    <>
      Departments could not be loaded.{' '}
      <Button
        type="button"
        variant="link"
        onClick={retry}
        className="h-auto p-0 text-[13px] font-medium text-foreground underline"
      >
        Retry
      </Button>
    </>
  );
}

function SignInSection({ form, isNew }: { form: Form; isNew: boolean }) {
  return (
    <FormSection
      title="Sign-in"
      description={
        isNew
          ? 'They must change the temporary password the first time they sign in.'
          : undefined
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          form={form}
          name="username"
          label="Username"
          hint="Letters, digits, and . _ - only."
        />
        <TextField
          form={form}
          name="email"
          label="Email"
          optional
          hint="Where reminder emails go (Admins and Fleet Officers)."
        />
      </div>
      {isNew && <TemporaryPasswordInput form={form} />}
    </FormSection>
  );
}

function TemporaryPasswordInput({ form }: { form: Form }) {
  const [isVisible, setIsVisible] = useState(false);
  const error = form.formState.errors.temporaryPassword?.message;
  const hint = 'Generate one, or type at least 10 characters.';
  const id = 'temporaryPassword';

  function generate(): void {
    form.setValue(
      'temporaryPassword',
      generateTemporaryPassword(form.getValues('username')),
      { shouldValidate: true, shouldDirty: true },
    );
    setIsVisible(true);
  }

  return (
    <FormField
      id={id}
      label="Temporary password"
      hint={hint}
      error={error}
      action={
        <Button type="button" variant="secondary" size="xs" onClick={generate}>
          <Sparkles aria-hidden /> Generate
        </Button>
      }
    >
      <InputGroup>
        <InputGroupInput
          id={id}
          type={isVisible ? 'text' : 'password'}
          autoComplete="new-password"
          spellCheck={false}
          className="font-mono tracking-wide"
          {...form.register('temporaryPassword')}
          aria-invalid={!!error}
          aria-describedby={describedBy(id, { hint, error })}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="icon-xs"
            aria-label={isVisible ? 'Hide password' : 'Show password'}
            onClick={() => setIsVisible(!isVisible)}
          >
            {isVisible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </FormField>
  );
}

function AccessSection({ form, user }: { form: Form; user?: UserAccount }) {
  const role = useWatch({ control: form.control, name: 'role' });
  const { errors, isSubmitting } = form.formState;
  const roleError = errors.role?.message;
  const isDriver = role === 'DRIVER';
  return (
    <FormSection title="Access">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="user-role" label="Role" error={roleError}>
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
                  else form.setValue('driverId', '', { shouldDirty: true });
                }}
              >
                <SelectTrigger
                  id="user-role"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  className="w-full"
                  aria-invalid={!!roleError}
                  aria-describedby={describedBy('user-role', {
                    error: roleError,
                  })}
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
        </FormField>
        {isDriver && <LinkedDriverPicker form={form} user={user} />}
      </div>
      <SwitchField
        id="user-approval"
        label="Can approve job orders"
        description={
          isDriver
            ? 'Drivers can’t approve job orders.'
            : 'Approve or return job orders submitted by others, never their own.'
        }
      >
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
              disabled={isSubmitting || isDriver}
              aria-describedby="user-approval-description"
            />
          )}
        />
      </SwitchField>
    </FormSection>
  );
}

function LinkedDriverPicker({
  form,
  user,
}: {
  form: Form;
  user?: UserAccount;
}) {
  const drivers = useQuery({
    queryKey: driverKeys.list(DRIVER_PICKER_QUERY),
    queryFn: ({ signal }) => listDrivers(DRIVER_PICKER_QUERY, signal),
    retry: false,
  });
  const options = (drivers.data?.data ?? []).map((driver) => ({
    value: driver.id,
    label: driverName(driver),
  }));
  // The current link stays selectable after its driver is deactivated.
  const current = user?.driver;
  if (current && !options.some(({ value }) => value === current.id))
    options.push({ value: current.id, label: current.name });

  return (
    <Controller
      name="driverId"
      control={form.control}
      render={({ field, fieldState }) => (
        <Combobox
          label="Linked driver"
          options={options}
          value={field.value}
          onChange={field.onChange}
          disabled={drivers.isPending || form.formState.isSubmitting}
          error={
            fieldState.error?.message ??
            (drivers.isError ? 'Drivers could not be loaded.' : undefined)
          }
          hint="Their trips, car washes, and assigned vehicle."
        />
      )}
    />
  );
}
