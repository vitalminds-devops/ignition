// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import type { Vehicle } from './api';
import { VehicleProfile } from './vehicle-pages';

vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const company: Vehicle = {
  id: 'v1',
  ownership: 'COMPANY',
  plateNumber: 'TEST 321',
  brand: 'Toyota',
  model: 'Hilux',
  company: { id: 'c1', name: 'Sample Company' },
  category: null,
  partner: null,
  mvNumber: null,
  orNumber: null,
  hasTopLoad: true,
  owner: null,
  status: null,
  manualStatusReason: null,
  currentDriver: null,
  compliance: null,
  latestOdometer: null,
  createdAt: '2026-11-20T01:00:00.000Z',
  updatedAt: '2026-11-20T01:00:00.000Z',
};

const permissions = {
  canUpdateVehicle: false,
  canReadCompliance: false,
  canReadHistory: true,
  canReadAssignments: false,
  canAssign: false,
  canDeactivateDriver: false,
  canRecordFuel: false,
  canReadSummary: false,
  canReadFuel: false,
  canReadParts: false,
  canUpdateFuel: false,
  canReadJobOrders: false,
  canCreateJobOrder: false,
  canReadChecklists: false,
  canReadCarWashes: false,
  canCreate: false,
  canUpdate: false,
  canVoid: false,
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each([
  ['Company', company, 'Sample Company'],
  [
    'Personal',
    {
      ...company,
      ownership: 'PERSONAL' as const,
      company: null,
      owner: {
        firstName: 'Sample',
        middleName: null,
        lastName: 'Owner',
        department: { id: 'd1', name: 'Sample Department' },
      },
    },
    'Sample Owner',
  ],
])(
  'shows the details of a %s vehicle above the tabs (TC-UI-06)',
  async (_, vehicle, fact) => {
    vi.mocked(getBrowserApi).mockReturnValue({
      list: vi.fn().mockResolvedValue({ data: [], meta: {} }),
      request: vi.fn().mockResolvedValue(vehicle),
      upload: vi.fn(),
    });
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <VehicleProfile
          vehicleId="v1"
          csrfToken="csrf"
          permissions={permissions}
        />
      </QueryClientProvider>,
    );
    const details = await screen.findByRole('region', {
      name: 'Vehicle details',
    });
    expect(details).toHaveTextContent(fact);
    expect(details).toHaveTextContent('Has top loadYes');
    expect(
      details.compareDocumentPosition(screen.getByRole('tablist')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  },
);
