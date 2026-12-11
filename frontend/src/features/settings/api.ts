import { getBrowserApi } from '@/lib/api-client';

export interface SystemSettings {
  reminderWindowDays: number;
  reminderSendTime: string;
  lastReminderRun: {
    runDate: string;
    status: 'RUNNING' | 'SENT' | 'NOTHING_TO_SEND' | 'FAILED';
    attempts: number;
    lastError: string | null;
    finishedAt: string | null;
  } | null;
}

export const settingsKeys = { detail: ['settings'] as const };

export function getSettings(signal?: AbortSignal): Promise<SystemSettings> {
  return getBrowserApi().request<SystemSettings>('/settings', { signal });
}

/** Every half hour of the day, "00:00" to "23:30". */
export const SEND_TIMES = Array.from({ length: 48 }, (_, index) =>
  [Math.floor(index / 2), (index % 2) * 30]
    .map((part) => String(part).padStart(2, '0'))
    .join(':'),
);
