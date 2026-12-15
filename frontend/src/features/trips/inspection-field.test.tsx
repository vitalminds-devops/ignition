// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import type { Inspection } from './api';
import { InspectionStep } from './inspection-field';

afterEach(cleanup);

function Harness({ initial = {} }: { initial?: Partial<Inspection> }) {
  const [value, setValue] = useState<Partial<Inspection>>(initial);
  return (
    <InspectionStep
      value={value}
      onChange={(item, result) => setValue({ ...value, [item]: result })}
    />
  );
}

it('labels each item group and each choice for screen readers', () => {
  render(<Harness />);
  const brakes = screen.getByRole('radiogroup', { name: 'Brakes' });
  expect(brakes).toBeTruthy();
  for (const name of ['Brakes: Good', 'Brakes: Bad', 'Brakes: For repair']) {
    expect(screen.getByRole('radio', { name })).toBeTruthy();
  }
  expect(screen.getAllByRole('radiogroup')).toHaveLength(11);
});

it('has no default answer and marks the chosen one as selected', async () => {
  render(<Harness />);
  const good = screen.getByRole('radio', { name: 'Lights: Good' });
  const repair = screen.getByRole('radio', { name: 'Lights: For repair' });
  expect(good.getAttribute('aria-checked')).toBe('false');
  expect(repair.getAttribute('aria-checked')).toBe('false');
  await userEvent.click(repair);
  expect(repair.getAttribute('aria-checked')).toBe('true');
  expect(good.getAttribute('aria-checked')).toBe('false');
});

it('counts the answered items', async () => {
  render(<Harness initial={{ brakes: 'GOOD' }} />);
  expect(screen.getByText('1 of 11 answered')).toBeTruthy();
  await userEvent.click(screen.getByRole('radio', { name: 'Oil: Bad' }));
  expect(screen.getByText('2 of 11 answered')).toBeTruthy();
  expect(
    screen.getByRole('progressbar', { name: 'Inspection progress' }),
  ).toBeTruthy();
});

it('keeps an answer when its pill is pressed again', async () => {
  render(<Harness initial={{ tires: 'GOOD' }} />);
  const good = screen.getByRole('radio', { name: 'Tires: Good' });
  await userEvent.click(good);
  expect(good.getAttribute('aria-checked')).toBe('true');
});
