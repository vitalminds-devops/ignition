// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { DashboardData, DashboardSections } from './api';
import { Dashboard } from './dashboard';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ getBrowserApi: () => ({ request }) }));
afterEach(cleanup);

const sections: Record<keyof DashboardSections, boolean> = {
  fleet: true,
  compliance: true,
  jobOrders: true,
  checklists: true,
  fuel: true,
  lowStockParts: true,
  recentActivity: true,
};
const dashboard: DashboardData = {
  from: '2026-12-01',
  to: '2026-12-31',
  fleet: {
    total: 1,
    byStatus: {
      AVAILABLE: 1,
      ASSIGNED: 0,
      UNDER_REPAIR: 0,
      UNDER_MAINTENANCE: 0,
      OUT_OF_SERVICE: 0,
      FOR_DISPOSAL: 0,
      DISPOSED: 0,
    },
  },
  compliance: null,
  jobOrders: {
    awaitingApproval: 1,
    awaitingMyApproval: 0,
    inProgress: 0,
    onHold: 0,
  },
  checklists: null,
  fuel: null,
  lowStockParts: null,
  recentActivity: null,
};

function show(canApprove: boolean, data = dashboard) {
  request.mockResolvedValue(data);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Dashboard sections={sections} canApprove={canApprove} />
    </QueryClientProvider>,
  );
}

it('TC-38.6 displays the approver queue even when empty and links to the filtered list', async () => {
  show(true);
  const link = await screen.findByRole('link', {
    name: 'Review job orders waiting for your approval',
  });
  expect(link).toHaveAttribute('href', '/job-orders?awaitingMyApproval=true');
  expect(screen.getByText('Awaiting my approval · 0')).toBeVisible();
  expect(screen.getByRole('link', { name: /Available/ })).toHaveAttribute(
    'href',
    '/vehicles?status=AVAILABLE',
  );
});

it('hides null sections and leaves the loaded sections visible when fuel fails', async () => {
  show(false, { ...dashboard, sectionErrors: ['fuel'] });
  expect(await screen.findByText('Could not load fuel usage.')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Fleet status' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Compliance' })).toBeNull();
  expect(screen.queryByText(/Awaiting my approval/)).toBeNull();
});
