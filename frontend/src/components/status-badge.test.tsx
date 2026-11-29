// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { StatusBadge } from './status-badge';

afterEach(cleanup);

it('keeps the words dark and colors only the icon', () => {
  render(<StatusBadge tone="done">Completed</StatusBadge>);

  const badge = screen.getByText('Completed');
  expect(badge).toHaveAttribute('data-tone', 'done');
  expect(badge).toHaveClass('text-foreground');
  expect(badge.querySelector('svg')).toHaveClass('fill-status-green');
});

it('makes urgent statuses bold, and solid on driver pages', () => {
  const { rerender } = render(
    <StatusBadge tone="danger">Expired 24 Nov 2026</StatusBadge>,
  );
  const badge = screen.getByText('Expired 24 Nov 2026');
  expect(badge).toHaveClass('font-semibold');
  expect(badge).not.toHaveClass('bg-danger');

  rerender(
    <StatusBadge tone="danger" size="lg">
      Expired 24 Nov 2026
    </StatusBadge>,
  );
  expect(screen.getByText('Expired 24 Nov 2026')).toHaveClass('bg-danger');
});

it('uses a line icon in the tone color when the icon is not filled', () => {
  render(<StatusBadge tone="progress">In progress</StatusBadge>);

  expect(screen.getByText('In progress').querySelector('svg')).toHaveClass(
    'text-status-blue',
  );
});
