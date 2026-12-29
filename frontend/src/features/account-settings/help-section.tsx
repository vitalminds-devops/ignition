'use client';

import type { JSX } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { clearRecentVehicles } from '@/features/shell/plate-search';
import { resetTutorials } from '@/features/tutorials/tutorial-memory';
import { SettingGroup, SettingRow } from './setting-row';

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

export function HelpSection({ userId }: { userId: string }): JSX.Element {
  return (
    <>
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
    </>
  );
}
