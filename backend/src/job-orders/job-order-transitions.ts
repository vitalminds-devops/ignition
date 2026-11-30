import { subject } from '@casl/ability';
import type { AppAbility } from '#src/authz/casl-prisma.js';
import type { JobOrderStatus } from '#src/generated/prisma/enums.js';

export const workStatuses = ['APPROVED', 'IN_PROGRESS', 'ON_HOLD'] as const;
const cancel: Partial<Record<JobOrderStatus, JobOrderStatus>> = {
  DRAFT: 'CANCELLED',
  FOR_APPROVAL: 'CANCELLED',
  APPROVED: 'CANCELLED',
  IN_PROGRESS: 'CANCELLED',
  ON_HOLD: 'CANCELLED',
};
const transitions = {
  submit: { DRAFT: 'FOR_APPROVAL' },
  return: { FOR_APPROVAL: 'DRAFT' },
  approve: { FOR_APPROVAL: 'APPROVED' },
  start: { APPROVED: 'IN_PROGRESS' },
  hold: { IN_PROGRESS: 'ON_HOLD' },
  resume: { ON_HOLD: 'IN_PROGRESS' },
  complete: { IN_PROGRESS: 'COMPLETED' },
  cancel,
} satisfies Record<string, Partial<Record<JobOrderStatus, JobOrderStatus>>>;

export type Transition = keyof typeof transitions;
export function nextStatus(
  status: JobOrderStatus,
  action: Transition,
): JobOrderStatus | null {
  const states: Partial<Record<JobOrderStatus, JobOrderStatus>> =
    transitions[action];
  return states[status] ?? null;
}

export function resetForScopeChange(
  status: JobOrderStatus,
): JobOrderStatus | null {
  if (status === 'APPROVED') return 'DRAFT';
  if (status === 'IN_PROGRESS' || status === 'ON_HOLD') return 'FOR_APPROVAL';
  return null;
}

export function isLocked(status: JobOrderStatus) {
  return status === 'COMPLETED' || status === 'CANCELLED';
}

export function allowedOrderActions(
  order: { status: JobOrderStatus; submittedById: string | null },
  ability?: AppAbility,
) {
  if (!ability || isLocked(order.status)) return [];
  const canEdit = ability.can('update', 'JobOrder');
  const actions: ('update' | Transition)[] = canEdit ? ['update'] : [];
  for (const action of Object.keys(transitions) as Transition[]) {
    if (!nextStatus(order.status, action)) continue;
    const allowed =
      action === 'approve'
        ? ability.can(action, subject('JobOrder', order))
        : action === 'return'
          ? ability.can(action, 'JobOrder')
          : canEdit;
    if (allowed) actions.push(action);
  }
  return actions;
}
