import { accessGroups } from './access';

export type SettingsSection = 'account' | 'access' | 'appearance' | 'help';

export const sectionLabels: Record<SettingsSection, string> = {
  account: 'Account',
  access: 'Your access',
  appearance: 'Appearance',
  help: 'Shortcuts and tours',
};

export interface Setting {
  /** The `SettingRow` id. */
  id: string;
  section: SettingsSection;
  group: string;
  label: string;
}

const SETTINGS: Setting[] = [
  {
    id: 'picture',
    section: 'account',
    group: 'Profile',
    label: 'Profile picture',
  },
  {
    id: 'firstName',
    section: 'account',
    group: 'Profile',
    label: 'First name',
  },
  {
    id: 'middleName',
    section: 'account',
    group: 'Profile',
    label: 'Middle name',
  },
  { id: 'lastName', section: 'account', group: 'Profile', label: 'Last name' },
  { id: 'jobTitle', section: 'account', group: 'Profile', label: 'Job title' },
  { id: 'username', section: 'account', group: 'Work', label: 'Username' },
  { id: 'role', section: 'account', group: 'Work', label: 'Role' },
  { id: 'department', section: 'account', group: 'Work', label: 'Department' },
  {
    id: 'approval',
    section: 'account',
    group: 'Work',
    label: 'Job order approval',
  },
  { id: 'password', section: 'account', group: 'Password', label: 'Password' },
  { id: 'theme', section: 'appearance', group: 'Theme', label: 'Theme' },
  {
    id: 'sidebar',
    section: 'appearance',
    group: 'Sidebar',
    label: 'Collapse the sidebar',
  },
  {
    id: 'shortcut-search',
    section: 'help',
    group: 'Keyboard shortcuts',
    label: 'Find a vehicle by plate',
  },
  {
    id: 'shortcut-sidebar',
    section: 'help',
    group: 'Keyboard shortcuts',
    label: 'Collapse or expand the sidebar',
  },
  {
    id: 'shortcut-settings',
    section: 'help',
    group: 'Keyboard shortcuts',
    label: 'Open account settings',
  },
  { id: 'tours', section: 'help', group: 'Tours', label: 'Show tours again' },
  {
    id: 'recent',
    section: 'help',
    group: 'This browser',
    label: 'Recent plate searches',
  },
];

export function accessRowId(label: string): string {
  return 'access-' + label.toLowerCase().replaceAll(' ', '-');
}

export function listSettings(
  ability: Parameters<typeof accessGroups>[0],
  isMobile: boolean,
): Setting[] {
  return [
    ...SETTINGS.filter(({ id }) => !isMobile || id !== 'sidebar'),
    ...accessGroups(ability).flatMap(({ label: group, items }) =>
      items.map(({ label }) => ({
        id: accessRowId(label),
        section: 'access' as const,
        group,
        label,
      })),
    ),
  ];
}

export function findSettings(query: string, settings: Setting[]): Setting[] {
  const term = query.trim().toLowerCase();
  if (!term) return [];
  return settings.filter(({ label, group, section }) =>
    [label, group, sectionLabels[section]].some((text) =>
      text.toLowerCase().includes(term),
    ),
  );
}
