// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CarWash } from './api';
import { CarWashDetail } from './car-wash-detail';

vi.mock('./car-wash-photo', () => ({ CarWashPhoto: () => null }));

afterEach(cleanup);

it.each([
  ['a dash when there are no notes', null, '—'],
  [
    'the line breaks of its notes',
    'First line\nSecond line',
    'First line\nSecond line',
  ],
])('shows a car wash with %s (TC-UI-07)', (_, notes, shown) => {
  const wash = {
    id: 'wash-1',
    vehicle: { id: 'v1', plateNumber: 'TEST 321' },
    driver: { id: 'd1', name: 'Sample Driver' },
    washDate: '2026-11-20',
    location: 'Motorpool',
    notes,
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
  const value = screen.getByText('Notes', {
    selector: 'dt',
  }).nextElementSibling;
  expect(value?.textContent).toBe(shown);
  expect(value).toHaveClass('whitespace-pre-wrap');
});
