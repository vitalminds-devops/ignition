import type {
  TutorialRegistration,
  TutorialStep,
} from '@/features/tutorials/tutorial-model';

/** Set manual status on the vehicle profile or a Vehicles row. */
export const SET_STATUS_TUTORIAL: TutorialRegistration = {
  id: 'action:vehicle.manual-status',
  label: 'Set manual status',
  steps: [
    {
      target: 'vehicle-manual-status',
      title: 'Pick the status',
      body: 'Out of service, For disposal, or Disposed. It replaces the status worked out from assignments, job orders, and compliance until you clear it.',
    },
    {
      target: 'reason',
      title: 'Say why',
      body: 'The reason shows under the status on the vehicle’s profile.',
    },
    {
      target: 'reason-confirm',
      title: 'Set the status',
      body: 'Cancel leaves the vehicle’s status as it is.',
    },
  ],
};

/** Clear manual status runs from a menu, so the tip points at that menu's button. */
export function clearStatusSteps(menuTarget: string): TutorialStep[] {
  return [
    {
      target: menuTarget,
      title: 'Clear the manual status',
      body: 'The vehicle goes back to the status worked out from its assignments, job orders, and compliance.',
    },
  ];
}
