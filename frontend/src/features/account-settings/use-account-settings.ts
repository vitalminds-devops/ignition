import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type { SettingsSection } from './settings-search';

/** Whether the Account settings window is open, and at which section. The shell holds it, over any page. */
export function useAccountSettings(pathname: string): {
  isOpen: boolean;
  section: SettingsSection;
  setSection: (section: SettingsSection) => void;
  open: (section: SettingsSection) => void;
  close: () => void;
} {
  // `/profile` sends people here, so old bookmarks still work.
  const isInAddress = useSearchParams().get('settings') === 'account';
  const [isOpenedHere, setIsOpenedHere] = useState(false);
  const [section, setSection] = useState<SettingsSection>('account');
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    // The shell outlives the page, so a discarded draft would too.
    setIsOpenedHere(false);
  }

  return {
    isOpen: isOpenedHere || isInAddress,
    section,
    setSection,
    open: (next) => {
      setSection(next);
      setIsOpenedHere(true);
    },
    close: () => {
      setIsOpenedHere(false);
      if (isInAddress) window.history.replaceState(null, '', pathname);
    },
  };
}
