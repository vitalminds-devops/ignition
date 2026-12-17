// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { complianceKeys } from './api';
import type { CompliancePeriod } from './api';
import { ComplianceTab } from './compliance-tab';

vi.mock('@/lib/env', () => ({
  getPublicEnv: () => ({ NEXT_PUBLIC_API_URL: '/api/v1' }),
}));

afterEach(cleanup);

test('a voided insurance period keeps separate image preview and download actions', async () => {
  const period: CompliancePeriod = {
    id: 'period',
    vehicleId: 'vehicle',
    type: 'INSURANCE',
    referenceNumber: 'INS-01',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    status: 'VOIDED',
    coverage: null,
    document: {
      id: 'document',
      originalName: 'policy.png',
      mimeType: 'image/png',
      sizeBytes: 100,
    },
    crDocument: null,
    voidReason: 'Replaced',
    voidedAt: '2026-06-01',
    voidedBy: null,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(complianceKeys.periods('vehicle'), { data: [period] });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <ComplianceTab
        vehicleId="vehicle"
        csrfToken="csrf"
        isDisposed={false}
        permissions={{ canCreate: false, canUpdate: false, canVoid: false }}
      />
    </QueryClientProvider>,
  );

  const insurance = within(screen.getByRole('region', { name: 'Insurance' }));
  expect(insurance.getByRole('link', { name: 'Download' })).toHaveAttribute(
    'href',
    '/api/v1/files/document',
  );
  await user.click(insurance.getByRole('button', { name: 'View document' }));
  const dialog = within(screen.getByRole('dialog', { name: 'policy.png' }));
  expect(dialog.getByRole('img', { name: 'policy.png' })).toHaveAttribute(
    'src',
    '/api/v1/files/document/preview',
  );
});
