'use client';

import { useAbility } from '@casl/react';
import { Copy } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';
import { toast } from 'sonner';
import { describedBy, FieldError } from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { UserAvatar } from '@/components/user-avatar';
import { FormError } from '@/features/auth/account-forms';
import type { useProfileForm } from '@/features/auth/account-forms';
import { roleLabels } from '@/features/auth/session';
import type { Session } from '@/features/auth/session';
import type { createAbility } from '@/features/shell/navigation';
import {
  settingId,
  SettingGroup,
  SettingRow,
  SettingValue,
} from './setting-row';

const PROFILE_FIELDS = [
  { name: 'firstName', label: 'First name', autoComplete: 'given-name' },
  {
    name: 'middleName',
    label: 'Middle name',
    autoComplete: 'additional-name',
    isOptional: true,
  },
  { name: 'lastName', label: 'Last name', autoComplete: 'family-name' },
  {
    name: 'jobTitle',
    label: 'Job title',
    autoComplete: 'organization-title',
    isOptional: true,
  },
] as const;

async function copyUsername(username: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(username);
    toast.success('Username copied.');
  } catch {
    // Browsers refuse without permission or HTTPS.
    toast.error('Unable to copy the username.');
  }
}

export function AccountSection({
  session: { user },
  form,
  isSaving,
}: {
  session: Session;
  form: ReturnType<typeof useProfileForm>['form'];
  isSaving: boolean;
}): JSX.Element {
  const ability = useAbility<ReturnType<typeof createAbility>>();
  const { errors } = form.formState;
  return (
    <>
      <FormError message={errors.root?.message} />
      <SettingGroup title="Profile">
        <SettingRow
          id="picture"
          label="Profile picture"
          description="Your initials, taken from your name."
        >
          <UserAvatar
            firstName={user.firstName}
            lastName={user.lastName}
            size="lg"
          />
        </SettingRow>
        {PROFILE_FIELDS.map(({ name, label, autoComplete, ...field }) => {
          const id = settingId(name) + '-input';
          const error = errors[name]?.message;
          return (
            <SettingRow
              key={name}
              id={name}
              htmlFor={id}
              isStacked
              label={
                <>
                  {label}
                  {'isOptional' in field && (
                    <span className="text-subtle-foreground"> (optional)</span>
                  )}
                </>
              }
            >
              <div className="space-y-1.5 sm:w-64 sm:shrink-0">
                <Input
                  {...form.register(name)}
                  id={id}
                  autoComplete={autoComplete}
                  maxLength={100}
                  // Not disabled: a disabled field can't take focus when its error arrives.
                  readOnly={isSaving}
                  aria-invalid={!!error}
                  aria-describedby={describedBy(id, { error })}
                />
                <FieldError id={id + '-error'} message={error} />
              </div>
            </SettingRow>
          );
        })}
      </SettingGroup>
      <SettingGroup title="Work" description="An Admin manages these details.">
        <SettingRow id="username" label="Username">
          <SettingValue>
            <span className="truncate font-mono text-[13px]">
              {user.username}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy username"
              onClick={() => void copyUsername(user.username)}
            >
              <Copy aria-hidden />
            </Button>
          </SettingValue>
        </SettingRow>
        <SettingRow id="role" label="Role">
          <SettingValue>{roleLabels[user.role]}</SettingValue>
        </SettingRow>
        <SettingRow id="department" label="Department">
          <SettingValue>{user.department?.name ?? '—'}</SettingValue>
        </SettingRow>
        <SettingRow id="approval" label="Job order approval">
          <SettingValue>
            {ability.can('approve', 'JobOrder')
              ? 'Can approve'
              : 'Can’t approve'}
          </SettingValue>
        </SettingRow>
      </SettingGroup>
      <SettingGroup title="Password">
        <SettingRow
          id="password"
          label="Password"
          description="10 to 64 characters. Changing it signs you out on other devices."
          isStacked
        >
          <Button asChild variant="outline" className="max-sm:self-start">
            <Link href="/change-password">Change password</Link>
          </Button>
        </SettingRow>
      </SettingGroup>
    </>
  );
}
