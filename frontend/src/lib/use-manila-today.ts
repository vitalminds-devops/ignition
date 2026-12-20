'use client';

import { useEffect, useState } from 'react';
import {
  fromManilaDateTimeInput,
  manilaToday,
  shiftCalendarDay,
} from './formatters';

export function useManilaToday(): string {
  const [today, setToday] = useState(manilaToday);
  useEffect(() => {
    const tomorrow = shiftCalendarDay(today, 1);
    const midnight = tomorrow && fromManilaDateTimeInput(tomorrow + 'T00:00');
    const delay = midnight ? Date.parse(midnight) - Date.now() : 60_000;
    const timer = setTimeout(() => setToday(manilaToday()), Math.max(delay, 1));
    function refresh() {
      setToday(manilaToday());
    }
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [today]);
  return today;
}
