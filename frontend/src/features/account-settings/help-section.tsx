'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { JSX } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DialogClose } from '@/components/ui/dialog';
import { clearRecentVehicles } from '@/features/shell/plate-search';
import { resetTutorials } from '@/features/tutorials/tutorial-memory';
import { SettingGroup, SettingRow } from './setting-row';

const OUTBOX_PATH = '/m/outbox';
const SHORTCUTS = [
  {
    id: 'shortcut-search',
    label: 'Find a vehicle by plate',
    keys: ['Ctrl', 'K'],
  },
  {
    id: 'shortcut-sidebar',
    label: 'Collapse or expand the sidebar',
    keys: ['Ctrl', 'B'],
  },
  {
    id: 'shortcut-settings',
    label: 'Open account settings',
    keys: ['Ctrl', 'Shift', ','],
  },
];

function ShortcutsHelp(): JSX.Element {
  return (
    <SettingGroup title="Keyboard shortcuts">
      {SHORTCUTS.map(({ id, label, keys }) => (
        <SettingRow key={id} id={id} label={label}>
          <span className="flex shrink-0 gap-1">
            {keys.map((key) => (
              <kbd
                key={key}
                className="grid h-6 min-w-6 place-items-center rounded-md border bg-fill px-1.5 font-sans text-xs"
              >
                {key}
              </kbd>
            ))}
          </span>
        </SettingRow>
      ))}
    </SettingGroup>
  );
}

function RecentSearchesHelp({ userId }: { userId: string }): JSX.Element {
  return (
    <SettingGroup title="This browser">
      <SettingRow
        id="recent"
        label="Recent plate searches"
        description="The last 5 vehicles you opened from search."
      >
        <Button
          variant="outline"
          aria-label="Clear recent plate searches"
          onClick={() => {
            clearRecentVehicles(userId);
            toast.success('Recent plate searches cleared.');
          }}
        >
          Clear
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}

function OutboxHelp(): JSX.Element {
  const isBehind = usePathname() === OUTBOX_PATH;
  return (
    <SettingGroup title="Outbox">
      <SettingRow
        id="outbox"
        label="Entries on this phone"
        description="Trips and car washes saved without signal wait here until they are sent."
      >
        {/* A link to the page behind the window would leave the window open. */}
        {isBehind ? (
          <DialogClose asChild>
            <Button variant="outline">Open Outbox</Button>
          </DialogClose>
        ) : (
          <Button asChild variant="outline">
            <Link href={OUTBOX_PATH}>Open Outbox</Link>
          </Button>
        )}
      </SettingRow>
    </SettingGroup>
  );
}

export function HelpSection({
  userId,
  isDriver,
}: {
  userId: string;
  isDriver: boolean;
}): JSX.Element {
  return (
    <>
      {!isDriver && <ShortcutsHelp />}
      <SettingGroup title="Tours">
        <SettingRow
          id="tours"
          label="Show tours again"
          description="Each page explains its controls the next time you open it."
        >
          <Button
            variant="outline"
            onClick={() => {
              resetTutorials(userId);
              toast.success('Tours will show again.');
            }}
          >
            Reset tours
          </Button>
        </SettingRow>
      </SettingGroup>
      {isDriver ? <OutboxHelp /> : <RecentSearchesHelp userId={userId} />}
    </>
  );
}
