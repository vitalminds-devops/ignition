'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { HTMLInputAutoCompleteAttribute } from 'react';
import { useForm } from 'react-hook-form';
import type {
  FieldValues,
  Path,
  UseFormRegisterReturn,
  UseFormSetError,
} from 'react-hook-form';
import { toast } from 'sonner';
import type { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  describedBy,
  FormField,
  FormSection,
} from '@/components/forms/form-field';
import { UnsavedChanges } from '@/components/forms/unsaved-changes';
import { Button } from '@/components/ui/button';
import { clearCachedPages } from '@/features/pwa/service-worker';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { allowLeaving } from '@/lib/unsaved-changes';
import { loginSchema, passwordSchema, profileSchema } from './schemas';
import { loginPath, signedInDestination } from './session';
import type { Session } from './session';

type ProfileValues = z.infer<typeof profileSchema>;

const PASSWORD_TUTORIAL = [
  {
    target: 'password-current',
    title: 'Enter your current password',
    body: 'Type the password you signed in with. The eye button shows what you typed.',
  },
  {
    target: 'password-new',
    title: 'Choose a new password',
    body: 'Use 10 to 64 characters, leave out your username, and type it twice.',
  },
  {
    target: 'password-save',
    title: 'Save the new password',
    body: 'Ignition then continues where you were going.',
  },
];

const PROFILE_TUTORIAL = [
  {
    target: 'profile-person',
    title: 'Update your name',
    body: 'Change your name or job title, then choose Save profile.',
  },
  {
    target: 'profile-password',
    title: 'Change your password',
    body: 'Open Change password to replace the one you sign in with.',
  },
  {
    target: 'profile-appearance',
    title: 'Choose a theme',
    body: 'Light, Dark, or System applies to your account in this browser.',
  },
];

const authMessages: Record<string, string> = {
  INVALID_CREDENTIALS: 'Invalid username or password.',
  ACCOUNT_INACTIVE: 'Your account is inactive. Contact your administrator.',
  RATE_LIMITED: 'Too many attempts. Try again in a few minutes.',
};

function showError<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
) {
  if (error instanceof ApiError) {
    const matched = error.details.filter((detail) =>
      fields.includes(detail.field as Path<T>),
    );
    for (const detail of matched)
      setError(
        detail.field as Path<T>,
        { message: detail.message },
        { shouldFocus: true },
      );
    if (matched.length) return;
    if (
      error.code === 'WRONG_CURRENT_PASSWORD' &&
      fields.includes('currentPassword' as Path<T>)
    ) {
      setError(
        'currentPassword' as Path<T>,
        { message: 'The current password is incorrect.' },
        { shouldFocus: true },
      );
      return;
    }
    setError('root', { message: authMessages[error.code] ?? error.message });
    return;
  }
  setError('root', { message: 'Unable to reach Ignition. Please try again.' });
}

/** A sign-in or account field on the shared form layer (DESIGN.md, Forms). */
function Field({
  label,
  registration,
  autoComplete,
  error,
  password,
  maxLength,
  optional,
  hint,
  placeholder,
  authStyle,
}: {
  label: string;
  registration: UseFormRegisterReturn;
  autoComplete?: HTMLInputAutoCompleteAttribute;
  error?: string;
  password?: boolean;
  maxLength?: number;
  optional?: boolean;
  hint?: string;
  placeholder?: string;
  authStyle?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const id = registration.name;
  const Control = password ? InputGroupInput : Input;
  const control = (
    <Control
      {...registration}
      id={id}
      type={password && !visible ? 'password' : 'text'}
      autoComplete={autoComplete}
      autoCapitalize={autoComplete === 'username' ? 'none' : undefined}
      spellCheck={password || autoComplete === 'username' ? false : undefined}
      maxLength={maxLength}
      placeholder={placeholder}
      aria-invalid={!!error}
      aria-describedby={describedBy(id, { hint, error })}
      className={
        authStyle && !password
          ? 'rounded-md border-input bg-background sm:h-11 focus-visible:ring-ring/35 motion-reduce:transition-none max-lg:bg-(--compact-input)'
          : undefined
      }
    />
  );
  return (
    <FormField
      id={id}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
      className={authStyle ? 'gap-2 [&>label]:text-sm' : undefined}
    >
      {password ? (
        <InputGroup
          className={
            authStyle
              ? 'rounded-md border-input bg-background sm:h-11 has-[[data-slot=input-group-control]:focus-visible]:ring-ring/35 motion-reduce:transition-none max-lg:bg-(--compact-input)'
              : undefined
          }
        >
          {control}
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-sm"
              onClick={() => setVisible(!visible)}
              className={
                authStyle ? 'motion-reduce:transition-none' : undefined
              }
              aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
            >
              {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      ) : (
        control
      )}
    </FormField>
  );
}

export function FormError({ message }: { message?: string }) {
  return message ? (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  ) : null;
}

const authFieldset = 'min-w-0 space-y-5';
const authSubmit = 'mt-2 h-11 w-full rounded-md motion-reduce:transition-none';

export function LoginForm({ next }: { next?: string }) {
  const form = useForm({ resolver: zodResolver(loginSchema) });
  const login = useMutation({
    gcTime: 0,
    mutationFn: async (input: { username: string; password: string }) => {
      const api = getBrowserApi();
      await api.request('/auth/login', { method: 'POST', json: input });
      return api.request<Session>('/auth/me');
    },
    onSuccess: async ({ user }) => {
      // A session that expired skips sign-out, so its cached driver pages (with that
      // user's id) could otherwise open for whoever signs in next (BR-38).
      await clearCachedPages().catch(() => undefined);
      window.location.assign(signedInDestination(user, next));
    },
    onError: (error) =>
      showError(error, form.setError, ['username', 'password']),
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((input) => login.mutate(input))}
    >
      <fieldset disabled={login.isPending} className={authFieldset}>
        <FormError message={errors.root?.message} />
        <Field
          label="Username"
          registration={form.register('username')}
          autoComplete="username"
          placeholder="Enter your username"
          maxLength={50}
          error={errors.username?.message}
          authStyle
        />
        <Field
          label="Password"
          registration={form.register('password')}
          autoComplete="current-password"
          placeholder="Enter your password"
          maxLength={64}
          error={errors.password?.message}
          password
          authStyle
        />
        <Button
          className={authSubmit}
          type="submit"
          isPending={login.isPending}
        >
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </fieldset>
    </form>
  );
}

export function PasswordForm({
  session,
  next,
}: {
  session: Session;
  next?: string;
}) {
  useTutorial({
    id: 'page:change-password',
    label: 'This page',
    steps: PASSWORD_TUTORIAL,
  });
  const form = useForm({
    resolver: zodResolver(passwordSchema(session.user.username)),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });
  const change = useMutation({
    gcTime: 0,
    mutationFn: async ({
      currentPassword,
      newPassword,
    }: {
      currentPassword: string;
      newPassword: string;
    }) => {
      const api = getBrowserApi();
      await api.request('/auth/password', {
        method: 'POST',
        csrfToken: session.csrfToken,
        json: { currentPassword, newPassword },
      });
      return api.request<Session>('/auth/me');
    },
    onSuccess: ({ user }) => {
      allowLeaving();
      window.location.assign(signedInDestination(user, next));
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'UNAUTHENTICATED') {
        allowLeaving();
        window.location.assign(loginPath(next));
        return;
      }
      showError(error, form.setError, [
        'currentPassword',
        'newPassword',
        'confirmPassword',
      ]);
    },
  });
  const { errors, dirtyFields } = form.formState;
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((input) => change.mutate(input))}
    >
      {/* Not disabled while saving: a disabled field can't take focus when its error arrives. */}
      <fieldset className={authFieldset}>
        <FormError message={errors.root?.message} />
        <div data-tour="password-current">
          <Field
            label="Current password"
            registration={form.register('currentPassword')}
            autoComplete="current-password"
            maxLength={64}
            error={errors.currentPassword?.message}
            password
            authStyle
          />
        </div>
        <div data-tour="password-new" className={authFieldset}>
          <Field
            label="New password"
            hint="Use 10 to 64 characters and leave out your username."
            registration={form.register('newPassword')}
            autoComplete="new-password"
            maxLength={64}
            error={errors.newPassword?.message}
            password
            authStyle
          />
          <Field
            label="Confirm new password"
            registration={form.register('confirmPassword')}
            autoComplete="new-password"
            maxLength={64}
            error={errors.confirmPassword?.message}
            password
            authStyle
          />
        </div>
        <Button
          data-tour="password-save"
          className={authSubmit}
          type="submit"
          isPending={change.isPending}
        >
          {change.isPending ? 'Saving password…' : 'Save password'}
        </Button>
      </fieldset>
      {/* Not the current password: a browser can fill it in by itself. */}
      <UnsavedChanges
        when={!!(dirtyFields.newPassword || dirtyFields.confirmPassword)}
      />
    </form>
  );
}

/** A person's own name and job title; saving sends only the changed fields. */
export function useProfileForm(
  session: Session,
  /** Runs before an API error shows, to bring a hidden form into view. */
  beforeError?: () => void,
) {
  const { user, csrfToken } = session;
  const router = useRouter();
  const form = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: user.firstName,
      middleName: user.middleName ?? '',
      lastName: user.lastName,
      jobTitle: user.jobTitle ?? '',
    },
  });
  const { dirtyFields } = form.formState;
  const save = useMutation({
    mutationFn: (values: ProfileValues) =>
      getBrowserApi().request('/auth/profile', {
        method: 'PATCH',
        csrfToken,
        json: Object.fromEntries(
          Object.entries({
            ...values,
            middleName: values.middleName || null,
            jobTitle: values.jobTitle || null,
          }).filter(([key]) => dirtyFields[key as keyof ProfileValues]),
        ),
      }),
    onSuccess: (_, values) => {
      form.reset(values);
      toast.success('Profile saved.');
      router.refresh();
    },
    onError: (error) => {
      beforeError?.();
      showError(error, form.setError, [
        'firstName',
        'middleName',
        'lastName',
        'jobTitle',
      ]);
    },
  });
  return { form, save };
}

/** The Person form on Profile; it also registers the Profile page tutorial. */
export function ProfileForm({ session }: { session: Session }) {
  useTutorial({
    id: 'page:profile',
    label: 'This page',
    steps: PROFILE_TUTORIAL,
  });
  const { form, save } = useProfileForm(session);
  const { errors, isDirty } = form.formState;
  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((input) => {
        if (isDirty) save.mutate(input);
      })}
    >
      <fieldset disabled={save.isPending} className="min-w-0 space-y-6">
        <FormError message={errors.root?.message} />
        <FormSection title="Person">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              label="First name"
              placeholder="Juan"
              registration={form.register('firstName')}
              autoComplete="given-name"
              maxLength={100}
              error={errors.firstName?.message}
            />
            <Field
              label="Middle name"
              placeholder="Santos"
              optional
              registration={form.register('middleName')}
              autoComplete="additional-name"
              maxLength={100}
              error={errors.middleName?.message}
            />
            <Field
              label="Last name"
              placeholder="Dela Cruz"
              registration={form.register('lastName')}
              autoComplete="family-name"
              maxLength={100}
              error={errors.lastName?.message}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Job title"
              placeholder="Fleet Officer"
              optional
              registration={form.register('jobTitle')}
              autoComplete="organization-title"
              maxLength={100}
              error={errors.jobTitle?.message}
            />
          </div>
        </FormSection>
        <Button type="submit" isPending={save.isPending}>
          {save.isPending ? 'Saving profile…' : 'Save profile'}
        </Button>
      </fieldset>
      <UnsavedChanges when={isDirty} />
    </form>
  );
}
