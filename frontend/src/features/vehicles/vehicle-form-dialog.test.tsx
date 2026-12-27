// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { getBrowserApi } from '@/lib/api-client';
import { setupRadixDom } from '@/test/radix';
import type { Vehicle } from './api';
import { AddVehicleDialog, EditVehicleButton } from './vehicle-form-dialog';

setupRadixDom();

const request = vi.fn();
vi.mock('@/lib/api-client', async (load) => ({
  ...(await load<typeof import('@/lib/api-client')>()),
  getBrowserApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const vehicle: Vehicle = {
  id: 'vehicle-1',
  ownership: 'PERSONAL',
  plateNumber: 'ABC 1234',
  brand: 'Toyota',
  model: 'Vios',
  company: null,
  category: null,
  partner: null,
  mvNumber: null,
  orNumber: null,
  hasTopLoad: false,
  owner: {
    firstName: 'Sample',
    middleName: null,
    lastName: 'Owner',
    department: { id: '44444444-4444-4444-8444-444444444444', name: 'Calapan' },
  },
  status: null,
  manualStatusReason: null,
  currentDriver: null,
  compliance: null,
  latestOdometer: null,
  createdAt: '2026-11-24T01:30:00.000Z',
  updatedAt: '2026-11-24T01:30:00.000Z',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderWithApi(ui: React.ReactNode): void {
  vi.mocked(getBrowserApi).mockReturnValue({
    request,
    list: vi.fn().mockResolvedValue({
      data: [],
      meta: { page: 1, pageSize: 100, totalItems: 0, totalPages: 1 },
    }),
    upload: vi.fn(),
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>,
  );
}

it('opens New vehicle with tabs and closes on Cancel', async () => {
  renderWithApi(<AddVehicleDialog csrfToken="csrf" />);
  await userEvent.click(screen.getByRole('button', { name: 'New vehicle' }));
  const dialog = await screen.findByRole('dialog', { name: 'New vehicle' });
  expect(
    within(dialog).getByRole('tab', { name: 'Registration' }),
  ).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('closes Edit vehicle after a save', async () => {
  request.mockResolvedValueOnce({ ...vehicle, model: 'Vios XLE' });
  renderWithApi(<EditVehicleButton vehicle={vehicle} csrfToken="csrf" />);
  await userEvent.click(screen.getByRole('button', { name: 'Edit vehicle' }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit ABC 1234' });
  const model = within(dialog).getByLabelText('Model');
  await userEvent.clear(model);
  await userEvent.type(model, 'Vios XLE');
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Save changes' }),
  );
  expect(request).toHaveBeenCalledWith('/vehicles/vehicle-1', {
    method: 'PATCH',
    csrfToken: 'csrf',
    json: { model: 'Vios XLE' },
  });
  await vi.waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
});

it('asks before a typed vehicle is discarded (TC-UI-12)', async () => {
  renderWithApi(<AddVehicleDialog csrfToken="csrf" />);
  await userEvent.click(screen.getByRole('button', { name: 'New vehicle' }));
  await userEvent.type(await screen.findByLabelText('Model'), 'Hilux');
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByLabelText('Model')).toHaveValue('Hilux');
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await userEvent.click(
    screen.getByRole('button', { name: 'Discard changes' }),
  );
  expect(screen.queryByRole('dialog')).toBeNull();
});
