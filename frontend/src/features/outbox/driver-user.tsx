'use client';

import { createContext, useContext } from 'react';
import type { JSX, ReactNode } from 'react';

const DriverUserContext = createContext<string | null>(null);

/** The signed-in driver's user id; the cached page shells carry it for offline use (BR-38). */
export function DriverUserProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}): JSX.Element {
  return <DriverUserContext value={userId}>{children}</DriverUserContext>;
}

/** Null outside the driver pages, e.g. office Dialogs that reuse the trip forms. */
export function useDriverUserId(): string | null {
  return useContext(DriverUserContext);
}
