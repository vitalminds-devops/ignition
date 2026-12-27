// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CarWash } from './api';
import { CarWashDetail } from './car-wash-detail';

vi.mock('./car-wash-photo', () => ({ CarWashPhoto: () => null }));

it('shows a dash when a car wash has no notes', () => {
  const wash = {
    id: 'wash-1',
    vehicle: { id: 'v1', plateNumber: 'TEST 321' },
    driver: { id: 'd1', name: 'Sample Driver' },
    washDate: '2026-11-20',
    location: 'Motorpool',
    notes: null,
    createdBy: { id: 'u1', name: 'Sample User' },
  } as CarWash;
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { staleTime: Infinity } },
        })
      }
    >
      <CarWashDetail initial={wash} csrfToken="csrf" canUpdate={false} />
    </QueryClientProvider>,
  );
  expect(
    screen.getByText('Notes', { selector: 'dt' }).nextElementSibling,
  ).toHaveTextContent('—');
});
