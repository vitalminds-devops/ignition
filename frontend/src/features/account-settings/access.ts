import type { LucideIcon } from 'lucide-react';
import { officeNavigation } from '@/features/shell/navigation';
import type { createAbility } from '@/features/shell/navigation';

export type AccessLabel =
  | 'View only'
  | 'View and edit'
  | 'View and approve'
  | 'View, edit, and approve'
  | 'View and export'
  | 'No access';

interface AccessGroup {
  label: string;
  items: { label: string; icon: LucideIcon; access: AccessLabel }[];
}

type Ability = ReturnType<typeof createAbility>;

/** What the signed-in person can do in each area of the sidebar. */
export function accessGroups(ability: Ability): AccessGroup[] {
  return officeNavigation
    .filter(
      ({ label }) =>
        label !== 'Overview' &&
        (label !== 'Admin' || ability.can('manage', 'User')),
    )
    .map(({ label, items }) => ({
      label,
      items: items.map((item) => ({
        label: item.label,
        icon: item.icon,
        access: accessTo(ability, item.subject),
      })),
    }));
}

function accessTo(ability: Ability, subject: string): AccessLabel {
  if (subject === 'Report')
    return ability.can('export', subject) ? 'View and export' : 'No access';
  const canEdit =
    ability.can('create', subject) || ability.can('update', subject);
  const canApprove = subject === 'JobOrder' && ability.can('approve', subject);
  if (canEdit && canApprove) return 'View, edit, and approve';
  if (canApprove) return 'View and approve';
  if (canEdit) return 'View and edit';
  return ability.can('read', subject) ? 'View only' : 'No access';
}
