// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ReminderBell } from './reminder-bell';

afterEach(cleanup);

it('shows the expiring count and links to the Expiring page (TC-13.1)', () => {
  render(<ReminderBell count={3} />);
  const bell = screen.getByRole('link', {
    name: 'Reminders, 3 expiring items',
  });
  expect(bell).toHaveAttribute('href', '/expiring');
  expect(bell).toHaveTextContent('3');
});

it('says "item" for a single reminder', () => {
  render(<ReminderBell count={1} />);
  expect(
    screen.getByRole('link', { name: 'Reminders, 1 expiring item' }),
  ).toBeInTheDocument();
});
