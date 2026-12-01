'use client';

import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import type { VehicleRef } from '@/features/trips/api';
import { driverWashPath } from './api';
import { CarWashForm } from './car-wash-form';

export function DriverCarWash({
  csrfToken,
  assignedVehicle,
}: {
  csrfToken: string;
  assignedVehicle: VehicleRef | null;
}): JSX.Element {
  const router = useRouter();
  const backToList = () => router.push(driverWashPath);
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">New car wash</h1>
      <CarWashForm
        mode="driver"
        csrfToken={csrfToken}
        assignedVehicle={assignedVehicle}
        onCancel={backToList}
        onSaved={backToList}
      />
    </section>
  );
}
