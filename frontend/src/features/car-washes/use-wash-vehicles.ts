'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import { useOfflineQuery } from '@/features/outbox/use-offline-query';
import type { VehicleRef } from '@/features/trips/api';
import { carWashKeys, listWashVehicleOptions } from './api';

/** The car wash vehicle choices; the saved copy without signal (AC-42.6). */
export function useWashVehicles(): UseQueryResult<VehicleRef[]> {
  return useOfflineQuery({
    queryKey: carWashKeys.vehicles,
    name: 'wash-vehicles',
    queryFn: listWashVehicleOptions,
  });
}
