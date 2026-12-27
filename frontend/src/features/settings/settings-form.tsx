'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { UnsavedChanges } from '@/components/forms/unsaved-changes';
import { showFormError } from '@/components/forms/form-errors';
import { describedBy, FormField } from '@/components/forms/form-field';
import { ErrorState, ForbiddenState } from '@/components/page-states';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { ApiError, getBrowserApi } from '@/lib/api-client';
import { useTutorial } from '@/features/tutorials/tutorial-provider';
import { getSettings, SEND_TIMES, settingsKeys } from './api';
import type { SystemSettings } from './api';
import { ReminderRunStatus } from './reminder-run-status';
import { settingsFormSchema } from './schemas';
import type { SettingsFormValues } from './schemas';

const FIELDS = ['reminderWindowDays', 'reminderSendTime'] as const;

const SETTINGS_TUTORIAL = [
  {
    target: 'settings-reminders',
    title: 'Set the reminders',
    body: 'Choose how many days before an expiry it shows as expiring soon, and when the daily email goes out.',
  },
  {
    target: 'settings-save',
    title: 'Save the changes',
    body: 'Save changes turns on once you change a value.',
  },
  {
    target: 'settings-run',
    title: 'Check the last email',
    body: 'See whether the latest daily reminder email was sent, and when it failed.',
  },
];

/** `/admin/settings`: the reminder window and the daily email time. */
export function SettingsPage({ csrfToken }: { csrfToken: string }) {
  useTutorial({
    id: 'page:settings',
    label: 'This page',
    steps: SETTINGS_TUTORIAL,
  });
  const settings = useQuery({
    queryKey: settingsKeys.detail,
    queryFn: ({ signal }) => getSettings(signal),
    retry: false,
  });

  let body;
  if (settings.error instanceof ApiError && settings.error.status === 403)
    body = <ForbiddenState />;
  else if (settings.isError)
    body = (
      <ErrorState
        retry={() => void settings.refetch()}
        requestId={
          settings.error instanceof ApiError
            ? settings.error.requestId
            : undefined
        }
      />
    );
  else if (settings.data)
    body = (
      <>
        <SettingsForm settings={settings.data} csrfToken={csrfToken} />
        <ReminderRunStatus run={settings.data.lastReminderRun} />
      </>
    );
  else body = <Skeleton aria-label="Loading settings" className="h-64" />;

  return (
    <section className="min-w-0 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-muted-foreground">
          Configure expiry reminders and the daily email schedule.
        </p>
      </header>
      {settings.data ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(20rem,0.8fr)]">
          <SettingsForm settings={settings.data} csrfToken={csrfToken} />
          <ReminderRunStatus run={settings.data.lastReminderRun} />
        </div>
      ) : (
        body
      )}
    </section>
  );
}

export function SettingsForm({
  settings,
  csrfToken,
}: {
  settings: SystemSettings;
  csrfToken: string;
}) {
  const queryClient = useQueryClient();
  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: {
      reminderWindowDays: settings.reminderWindowDays,
      reminderSendTime: settings.reminderSendTime,
    },
  });
  const { errors, isSubmitting, dirtyFields, isDirty } = form.formState;

  async function submit(values: SettingsFormValues): Promise<void> {
    const json = Object.fromEntries(
      FIELDS.filter((field) => dirtyFields[field]).map((field) => [
        field,
        values[field],
      ]),
    );
    if (!Object.keys(json).length) return;
    try {
      const saved = await getBrowserApi().request<SystemSettings>('/settings', {
        method: 'PATCH',
        json,
        csrfToken,
      });
      queryClient.setQueryData(settingsKeys.detail, saved);
      form.reset({
        reminderWindowDays: saved.reminderWindowDays,
        reminderSendTime: saved.reminderSendTime,
      });
      toast.success('Settings saved');
    } catch (error) {
      showFormError(error, FIELDS, form.setError);
    }
  }

  const windowError = errors.reminderWindowDays?.message;
  const windowHint = 'Days before an expiry when it shows as expiring soon.';
  const timeError = errors.reminderSendTime?.message;
  const timeHint = 'Asia/Manila time, in 30-minute steps up to 18:00.';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reminder preferences</CardTitle>
        <CardDescription>
          Set when records are marked as expiring soon and when reminder emails
          are sent.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(event) => void form.handleSubmit(submit)(event)}
          className="space-y-6"
        >
          <div
            data-tour="settings-reminders"
            className="grid gap-5 sm:grid-cols-2"
          >
            <FormField
              id="reminderWindowDays"
              label="Reminder window"
              hint={windowHint}
              error={windowError}
            >
              <Input
                id="reminderWindowDays"
                type="number"
                inputMode="numeric"
                min={1}
                max={180}
                step={1}
                aria-invalid={Boolean(windowError)}
                aria-describedby={describedBy('reminderWindowDays', {
                  hint: windowHint,
                  error: windowError,
                })}
                {...form.register('reminderWindowDays', {
                  valueAsNumber: true,
                })}
              />
            </FormField>
            <Controller
              name="reminderSendTime"
              control={form.control}
              render={({ field }) => (
                <FormField
                  id="reminderSendTime"
                  label="Reminder email time"
                  hint={timeHint}
                  error={timeError}
                >
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="reminderSendTime"
                      ref={field.ref}
                      className="w-full"
                      aria-invalid={Boolean(timeError)}
                      aria-describedby={describedBy('reminderSendTime', {
                        hint: timeHint,
                        error: timeError,
                      })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SEND_TIMES.map((time) => (
                        <SelectItem key={time} value={time}>
                          {time}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
              )}
            />
          </div>
          <CardFooter className="-mx-6 -mb-6 flex-col-reverse gap-3 border-t bg-muted/20 px-6 py-4 sm:flex-row sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Times use Asia/Manila time.
            </p>
            <Button
              type="submit"
              disabled={isSubmitting || !isDirty}
              data-tour="settings-save"
            >
              {isSubmitting && <Spinner />}
              {isSubmitting ? 'Saving' : 'Save changes'}
            </Button>
          </CardFooter>
          <UnsavedChanges when={isDirty} />
        </form>
      </CardContent>
    </Card>
  );
}
