'use client';

import { useAbility } from '@casl/react';
import type { JSX } from 'react';
import type { createAbility } from '@/features/shell/navigation';
import { accessGroups } from './access';
import { SettingGroup, SettingRow, SettingValue } from './setting-row';
import { accessRowId } from './settings-search';

export function AccessSection({
  isDriver,
}: {
  isDriver: boolean;
}): JSX.Element {
  const ability = useAbility<ReturnType<typeof createAbility>>();
  return (
    <>
      <p className="text-muted-foreground">
        What your role lets you do. Ask an Admin to change it.
      </p>
      {accessGroups(ability, isDriver).map(({ label: group, items }) => (
        <SettingGroup key={group} title={group}>
          {items.map(({ label, icon: Icon, access }) => (
            <SettingRow
              key={label}
              id={accessRowId(label)}
              label={
                <span className="flex items-center gap-3">
                  <Icon aria-hidden className="size-4 text-muted-foreground" />
                  {label}
                </span>
              }
            >
              <SettingValue>{access}</SettingValue>
            </SettingRow>
          ))}
        </SettingGroup>
      ))}
    </>
  );
}
