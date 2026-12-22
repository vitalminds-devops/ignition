// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { TripSummary } from './api';
import { MyVehicle } from './my-vehicle';

afterEach(cleanup);

const vehicle = {
  id: 'vehicle-1',
  plateNumber: 'TEST 321',
  brand: 'Toyota',
  model: 'Hilux',
};

const trip: TripSummary = {
  id: 'trip-1',
  vehicle,
  driver: { id: 'driver-1', name: 'Sample Driver' },
  startedAt: '2026-11-24T01:30:00.000Z',
  status: 'COMPLETED',
  isOverdue: false,
  hasIssues: false,
  origin: { id: 'origin', name: 'Motorpool' },
  destination: { id: 'destination', name: 'Calapan Port' },
  odometerIn: '48220.0',
  odometerOut: '48231.5',
  distance: '11.5',
};

it('shows the assigned vehicle, dated compliance and its recent trips (TC-06.4)', () => {
  render(
    <MyVehicle
      vehicle={{
        ...vehicle,
        latestOdometer: '48231.5',
        compliance: {
          overall: 'COMPLIANT',
          registration: {
            status: 'ACTIVE',
            endDate: '2026-12-31',
            daysLeft: 30,
          },
          insurance: { status: 'ACTIVE', endDate: '2027-01-31', daysLeft: 61 },
          topLoad: { status: 'ACTIVE', endDate: '2027-03-31', daysLeft: 120 },
        },
      }}
      trips={[trip]}
    />,
  );
  expect(screen.getByRole('heading', { name: 'My vehicle' })).toBeVisible();
  expect(screen.getByText('Toyota Hilux')).toBeVisible();
  expect(screen.getByText('48,231.5 km')).toBeVisible();
  expect(screen.getByText('Valid to 31 Dec 2026')).toBeVisible();
  expect(screen.getByText('Valid to 31 Jan 2027')).toBeVisible();
  expect(screen.getByRole('link', { name: /Calapan Port/ })).toHaveAttribute(
    'href',
    '/m/trips/trip-1',
  );
  expect(screen.queryByRole('tab')).toBeNull();
});

it('shows an empty state when no vehicle is assigned', () => {
  render(<MyVehicle vehicle={null} trips={[]} />);
  expect(
    screen.getByRole('heading', { name: 'No vehicle assigned' }),
  ).toBeVisible();
  expect(screen.queryByText('Recent trips')).toBeNull();
});
