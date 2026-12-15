// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { describedBy, FormField } from './form-field';

afterEach(cleanup);

describe('describedBy', () => {
  it('lists the hint and error ids that are present', () => {
    expect(describedBy('name', { hint: 'Hint', error: 'Wrong' })).toBe(
      'name-hint name-error',
    );
    expect(describedBy('name', { error: 'Wrong' })).toBe('name-error');
  });

  it('returns undefined when there is nothing to describe', () => {
    expect(describedBy('name', {})).toBeUndefined();
  });
});

describe('FormField', () => {
  it('marks optional fields and shows the hint', () => {
    render(
      <FormField id="title" label="Job title" optional hint="Shown on reports.">
        <input id="title" />
      </FormField>,
    );

    expect(screen.getByLabelText('Job title (optional)')).toBeInTheDocument();
    expect(screen.getByText('Shown on reports.')).toHaveAttribute(
      'id',
      'title-hint',
    );
  });

  it('replaces the hint with an announced error', () => {
    render(
      <FormField
        id="title"
        label="Job title"
        hint="Shown on reports."
        error="Too long."
      >
        <input id="title" />
      </FormField>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Too long.');
    expect(screen.queryByText('Shown on reports.')).toBeNull();
  });
});
