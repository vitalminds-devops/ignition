import { describe, expect, it, vi } from 'vitest';
import { MailTemplates } from '#src/mail/mail-templates.js';
import { updateSettingsSchema } from '#src/settings/settings.schemas.js';
import { buildDigest } from './reminder-digest.js';
import type { ReminderItem } from './reminder-digest.js';
import { isInSendWindow, ReminderDigestJob } from './reminder-digest.job.js';

const ORIGIN = 'https://ignition.example.test';

function item(overrides: Partial<ReminderItem>): ReminderItem {
  return {
    kind: 'REGISTRATION',
    status: 'EXPIRING_SOON',
    dueDate: '2026-12-10',
    daysLeft: 10,
    vehicle: {
      id: 'v1',
      plateNumber: 'NBC 1234',
      brand: 'Mitsubishi',
      model: 'L300',
    },
    driver: null,
    recordId: 'v1',
    ...overrides,
  };
}

describe('buildDigest (TC-13.2)', () => {
  it('lists a license by driver name with a link to the driver (BR-13)', () => {
    const digest = buildDigest(
      [
        item({
          kind: 'DRIVER_LICENSE',
          dueDate: '2026-12-03',
          daysLeft: 3,
          vehicle: null,
          driver: { id: 'd1', name: 'Juan D. Cruz' },
          recordId: 'd1',
        }),
      ],
      ORIGIN,
    );
    expect(digest.groups).toEqual([
      {
        title: 'Driver licenses',
        lines: [
          {
            plate: 'Juan D. Cruz',
            vehicle: 'license',
            due: '3 Dec 2026',
            when: 'Expires in 3 days',
            url: `${ORIGIN}/drivers/d1`,
          },
        ],
      },
    ]);
  });

  it('puts top load in its own group after insurance (BR-12)', () => {
    const digest = buildDigest(
      [
        item({
          kind: 'DRIVER_LICENSE',
          vehicle: null,
          driver: { id: 'd1', name: 'Juan D. Cruz' },
          recordId: 'd1',
        }),
        item({ kind: 'TOP_LOAD' }),
        item({ kind: 'INSURANCE' }),
      ],
      ORIGIN,
    );
    expect(digest.groups.map(({ title }) => title)).toEqual([
      'Insurance',
      'Top load',
      'Driver licenses',
    ]);
  });

  it('groups items by type, most urgent first, with days left and links', () => {
    const digest = buildDigest(
      [
        item({ daysLeft: 10 }),
        item({
          kind: 'INSURANCE',
          status: 'EXPIRED',
          dueDate: '2026-11-28',
          daysLeft: -2,
        }),
        item({
          vehicle: {
            id: 'v2',
            plateNumber: 'ABC 5678',
            brand: 'Toyota',
            model: 'Hilux',
          },
          daysLeft: 0,
          dueDate: '2026-11-30',
        }),
      ],
      ORIGIN,
    );
    expect(digest).toEqual({
      total: 3,
      groups: [
        {
          title: 'Registration',
          lines: [
            {
              plate: 'ABC 5678',
              vehicle: 'Toyota Hilux',
              due: '30 Nov 2026',
              when: 'Expires today',
              url: ORIGIN + '/vehicles/v2?tab=compliance',
            },
            {
              plate: 'NBC 1234',
              vehicle: 'Mitsubishi L300',
              due: '10 Dec 2026',
              when: 'Expires in 10 days',
              url: ORIGIN + '/vehicles/v1?tab=compliance',
            },
          ],
        },
        {
          title: 'Insurance',
          lines: [
            {
              plate: 'NBC 1234',
              vehicle: 'Mitsubishi L300',
              due: '28 Nov 2026',
              when: 'Expired 2 days ago',
              url: ORIGIN + '/vehicles/v1?tab=compliance',
            },
          ],
        },
      ],
    });
  });

  it('carries plates, vehicle names, and dates only (BR-13)', async () => {
    const rendered = await new MailTemplates().renderDigest(
      buildDigest([item({})], ORIGIN),
    );
    expect(rendered.subject).toBe('Ignition: 1 item needs renewal');
    expect(rendered.text).toBe(
      '1 item needs renewal\n\nRegistration\n- NBC 1234 Mitsubishi L300: Expires in 10 days (10 Dec 2026) ' +
        ORIGIN +
        '/vehicles/v1?tab=compliance',
    );
    expect(rendered.html).toContain('NBC 1234');
  });

  it('escapes staff-typed text in the HTML', async () => {
    const rendered = await new MailTemplates().renderDigest(
      buildDigest(
        [
          item({
            vehicle: {
              id: 'v1',
              plateNumber: '<b>X</b>',
              brand: 'A&B',
              model: 'M',
            },
          }),
        ],
        ORIGIN,
      ),
    );
    expect(rendered.html).not.toContain('<b>X</b>');
    expect(rendered.html).toContain('&#60;b&#62;X');
  });
});

it.each([
  ['2026-11-29T22:59:00.000Z', '07:00', false],
  ['2026-11-29T23:00:00.000Z', '07:00', true],
  ['2026-11-30T10:00:00.000Z', '07:00', true],
  ['2026-11-30T10:30:00.000Z', '07:00', false],
  ['2026-11-30T00:00:00.000Z', '08:30', false],
  ['2026-11-30T00:30:00.000Z', '08:30', true],
])(
  'at %s with send time %s the digest window is open: %s',
  (now, sendTime, open) => {
    expect(isInSendWindow(new Date(now), sendTime)).toBe(open);
  },
);

it('has a tick inside the send window for every time Settings accepts (TC-13.5)', () => {
  const ticks = Array.from(
    { length: 48 },
    (_, index) => new Date(Date.UTC(2026, 10, 29, 16, index * 30)),
  );
  const accepted = Array.from({ length: 48 }, (_, index) =>
    [Math.floor(index / 2), (index % 2) * 30]
      .map((part) => String(part).padStart(2, '0'))
      .join(':'),
  ).filter(
    (reminderSendTime) =>
      updateSettingsSchema.safeParse({ reminderSendTime }).success,
  );
  expect(accepted).toHaveLength(37);
  expect(accepted.at(-1)).toBe('18:00');
  expect(
    accepted.filter(
      (time) => !ticks.some((tick) => isInSendWindow(tick, time)),
    ),
  ).toEqual([]);
});

describe('ReminderDigestJob send and retry (TC-13.3, TC-13.4)', () => {
  function job({
    items,
    send,
  }: {
    items: ReminderItem[];
    send: ReturnType<typeof vi.fn>;
  }) {
    const logger = { info: vi.fn(), warn: vi.fn() };
    const instance = new ReminderDigestJob(
      {
        user: {
          findMany: vi
            .fn()
            .mockResolvedValue([{ email: 'fleet@example.test' }]),
        },
      } as never,
      () => new Date('2026-11-30T00:00:00.000Z'),
      { send: send as (message: unknown) => Promise<void> },
      [0, 0],
      { origin: ORIGIN } as never,
      {
        runOnce: (_name: string, work: () => Promise<string>) =>
          work().catch(() => 'FAILED'),
      } as never,
      { list: vi.fn().mockResolvedValue(items) } as never,
      {} as never,
      new MailTemplates(),
      logger as never,
    );
    return { instance, logger };
  }

  it('sends nothing when nothing is due', async () => {
    const send = vi.fn();
    const { instance } = job({ items: [], send });
    await expect(instance.run()).resolves.toBe('NOTHING_TO_SEND');
    expect(send).not.toHaveBeenCalled();
  });

  it('retries a failed send and succeeds on the third attempt', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce(undefined);
    const { instance, logger } = job({ items: [item({})], send });
    await expect(instance.run()).resolves.toBe('SENT');
    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ to: ['fleet@example.test'] }),
    );
    expect(logger.warn).toHaveBeenCalledWith({
      event: 'reminder.email_failed',
      attempt: 2,
      error: 'Error',
    });
  });

  it('fails the run after three failed attempts so the next tick retries', async () => {
    const send = vi.fn().mockRejectedValue(new Error('down'));
    const { instance } = job({ items: [item({})], send });
    await expect(instance.run()).resolves.toBe('FAILED');
    expect(send).toHaveBeenCalledTimes(3);
  });
});
