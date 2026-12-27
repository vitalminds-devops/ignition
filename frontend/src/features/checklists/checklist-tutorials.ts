import type { TutorialRegistration } from '@/features/tutorials/tutorial-model';

/** Edit on a checklist page or a Checklists row: the office branch of the driver's trip form. */
export const EDIT_CHECKLIST_TUTORIAL: TutorialRegistration = {
  id: 'action:checklist.edit',
  label: 'Edit checklist',
  steps: [
    {
      target: 'checklist-fix-odometer',
      title: 'Correct the odometer readings',
      body: 'You can correct a reading without a new photo. On a completed checklist, you can also correct the odometer out.',
    },
    {
      target: 'checklist-fix-trip',
      title: 'Correct the trip details',
      body: 'Fix the start time, origin, or destination. The vehicle stays the same.',
    },
    {
      target: 'checklist-fix-inspection',
      title: 'Correct the inspection',
      body: 'An item marked Bad or For repair flags the checklist, so a job order can be created from it.',
    },
    {
      target: 'checklist-fix-save',
      title: 'Save the correction',
      body: 'Saving keeps the trip’s current status. The audit trail keeps the driver’s original answers.',
    },
  ],
};

/** Complete for the driver on a checklist page or a Checklists row. */
export const COMPLETE_CHECKLIST_TUTORIAL: TutorialRegistration = {
  id: 'action:checklist.complete',
  label: 'Complete for the driver',
  steps: [
    {
      target: 'checklist-complete-reading',
      title: 'Enter the odometer out',
      body: 'Type the reading and add a photo of the odometer. The trip distance updates as you type.',
    },
    {
      target: 'checklist-complete-save',
      title: 'End the trip',
      body: 'A trip over 1,000 km asks you to confirm first; over 10,000 km can’t be saved. The vehicle is then free for its next trip.',
    },
  ],
};
