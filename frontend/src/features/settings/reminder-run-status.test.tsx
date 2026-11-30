// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ReminderRunStatus } from './reminder-run-status';

afterEach(cleanup);

const run = {
  runDate: '2026-11-30',
  status: 'SENT' as const,
  attempts: 1,
  lastError: null,
  finishedAt: '2026-11-29T23:00:05.000Z',
};

it('shows the last run with its status and attempts', () => {
  render(<ReminderRunStatus run={run} />);
  expect(screen.getByText('30 Nov 2026')).toBeInTheDocument();
  expect(screen.getByText('Sent')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('warns when the last run failed (AC-13.4)', () => {
  render(
    <ReminderRunStatus
      run={{
        ...run,
        status: 'FAILED',
        attempts: 3,
        lastError: 'Job execution failed.',
      }}
    />,
  );
  expect(screen.getByText('The reminder email failed')).toBeInTheDocument();
  expect(screen.getByText(/In-app reminders still work/)).toBeInTheDocument();
  expect(screen.getByText('3')).toBeInTheDocument();
});

it('says when no reminder email has run yet', () => {
  render(<ReminderRunStatus run={null} />);
  expect(
    screen.getByText('No reminder email has run yet.'),
  ).toBeInTheDocument();
});
