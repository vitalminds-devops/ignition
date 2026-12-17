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
  expect(
    insurance.getByRole('link', { name: 'Download policy' }),
  ).toHaveAttribute('href', '/api/v1/files/document');
  await user.click(insurance.getByRole('button', { name: 'View policy' }));
  const dialog = within(screen.getByRole('dialog', { name: 'policy.png' }));
  expect(dialog.getByRole('img', { name: 'policy.png' })).toHaveAttribute(
    'src',
    '/api/v1/files/document/preview',
  );
});

const file = (id: string) => ({
  id,
  originalName: id + '.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 100,
});

function renderRegistration(period: Partial<CompliancePeriod>) {
  const registration: CompliancePeriod = {
    id: 'registration',
    vehicleId: 'vehicle',
    type: 'REGISTRATION',
    referenceNumber: 'REG-01',
    startDate: '2026-01-01',
    endDate: '2027-01-01',
    status: 'ACTIVE',
    coverage: 'ACTIVE',
    document: file('or'),
    crDocument: file('cr'),
    voidReason: null,
    voidedAt: null,
    voidedBy: null,
    ...period,
  };
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  client.setQueryData(complianceKeys.periods('vehicle'), {
    data: [registration],
  });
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
  return within(screen.getByRole('region', { name: 'Registration' }));
}

test('a registration period has its own View and Download for the OR and the CR (AC-12.5)', () => {
  const registration = renderRegistration({});
  expect(
    registration.getByRole('button', { name: 'View OR' }),
  ).toBeInTheDocument();
  expect(
    registration.getByRole('button', { name: 'View CR' }),
  ).toBeInTheDocument();
  expect(
    registration.getByRole('link', { name: 'Download OR' }),
  ).toHaveAttribute('href', '/api/v1/files/or');
  expect(
    registration.getByRole('link', { name: 'Download CR' }),
  ).toHaveAttribute('href', '/api/v1/files/cr');
});

test('each document is one split button: its label views it and an icon downloads it', () => {
  const registration = renderRegistration({});
  const [or, cr] = registration.getAllByRole('group');
  expect(within(or).getByRole('button', { name: 'View OR' })).toHaveTextContent(
    /^OR$/,
  );
  expect(
    within(or).getByRole('link', { name: 'Download OR' }),
  ).toHaveTextContent(/^$/);
  expect(within(cr).getByRole('button', { name: 'View CR' })).toHaveTextContent(
    /^CR$/,
  );
});

test('a voided registration period keeps both document actions (AC-12.5)', () => {
  const registration = renderRegistration({
    status: 'VOIDED',
    coverage: null,
    voidReason: 'Replaced',
  });
  expect(
    registration.getByRole('link', { name: 'Download OR' }),
  ).toBeInTheDocument();
  expect(
    registration.getByRole('link', { name: 'Download CR' }),
  ).toBeInTheDocument();
});

test('a registration period saved without a CR says so (AC-09.5)', () => {
  const registration = renderRegistration({ crDocument: null });
  expect(registration.getByText('CR not uploaded')).toBeInTheDocument();
  expect(
    registration.queryByRole('button', { name: 'View CR' }),
  ).not.toBeInTheDocument();
  expect(
    registration.getByRole('button', { name: 'View OR' }),
  ).toBeInTheDocument();
});
