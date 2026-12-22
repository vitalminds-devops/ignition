// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ComplianceBadge, ComplianceStateBadge } from './compliance-badge';

afterEach(cleanup);

function toneOf(text: string | RegExp): string | null {
  return (
    screen.getByText(text).closest('[data-tone]')?.getAttribute('data-tone') ??
    null
  );
}

it.each([
  ['COMPLIANT', 'Compliant', null],
  ['EXPIRING_SOON', 'Expiring soon', 'warning'],
  ['EXPIRED', 'Expired', 'danger'],
  ['MISSING', 'Missing', 'danger'],
] as const)('shows %s overall as "%s" (TC-08.2)', (overall, text, tone) => {
  render(<ComplianceBadge overall={overall} />);
  expect(toneOf(text)).toBe(tone);
});

it.each([
  [
    { status: 'ACTIVE', endDate: '2027-03-14', daysLeft: 104 },
    'Valid to 14 Mar 2027',
    null,
  ],
  [
    { status: 'EXPIRING_SOON', endDate: '2026-12-12', daysLeft: 12 },
    'Expires in 12 days',
    'warning',
  ],
  [
    { status: 'EXPIRING_SOON', endDate: '2026-11-30', daysLeft: 0 },
    'Expires today',
    'warning',
  ],
  [
    { status: 'EXPIRED', endDate: '2026-11-24', daysLeft: -6 },
    'Expired 24 Nov 2026',
    'danger',
  ],
  [{ status: 'MISSING', endDate: null, daysLeft: null }, 'Missing', 'danger'],
  [
    { status: 'NOT_APPLICABLE', endDate: null, daysLeft: null },
    'Not applicable',
    null,
  ],
  [
    { status: 'UPCOMING', endDate: '2027-12-10', daysLeft: null },
    'Upcoming',
    'neutral',
  ],
] as const)('states %j as a dated fact', (state, text, tone) => {
  render(<ComplianceStateBadge state={state} />);
  expect(toneOf(text)).toBe(tone);
});
