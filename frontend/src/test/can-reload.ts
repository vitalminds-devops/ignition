import { fireEvent } from '@testing-library/react';

/** False when the browser would warn that unsaved changes are lost. */
export function canReload(): boolean {
  return fireEvent(window, new Event('beforeunload', { cancelable: true }));
}
