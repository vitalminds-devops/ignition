import { describe, expect, it } from 'vitest';
import { directoryQuery, formSchema } from './directory';

describe('directoryQuery', () => {
  it('defaults to active records and supports all statuses', () => {
    expect(directoryQuery('vendors', new URLSearchParams()).toString()).toBe(
      'isActive=true',
    );
    expect(
      directoryQuery('vendors', new URLSearchParams('isActive=all')).toString(),
    ).toBe('');
    expect(
      directoryQuery(
        'mechanics',
        new URLSearchParams('isActive=false&sort=lastName:desc'),
      ).toString(),
    ).toBe('isActive=false&sort=lastName%3Adesc');
  });

  it('does not send unsupported sorts or pagination to the API', () => {
    expect(
      directoryQuery(
        'mechanics',
        new URLSearchParams('sort=code:asc&page=0&pageSize=500'),
      ).toString(),
    ).toBe('isActive=true');
  });
});

describe('directory forms', () => {
  const fields = {
    name: '',
    firstName: '',
    lastName: '',
    middleName: '',
    contactNumber: '',
    address: '',
    isActive: true,
  };

  it('requires the appropriate names and checks phone and address formats', () => {
    expect(formSchema('vendors').safeParse(fields).success).toBe(false);
    expect(
      formSchema('mechanics').safeParse({ ...fields, firstName: 'Test' })
        .success,
    ).toBe(false);
    expect(
      formSchema('vendors').safeParse({
        ...fields,
        name: 'Valid',
        contactNumber: '1234',
      }).success,
    ).toBe(false);
    expect(
      formSchema('vendors').safeParse({
        ...fields,
        name: 'Valid',
        address: 'x'.repeat(256),
      }).success,
    ).toBe(false);
    expect(
      formSchema('vendors').safeParse({
        ...fields,
        name: 'Valid',
        contactNumber: '09171234567',
      }).success,
    ).toBe(true);
    expect(
      formSchema('mechanics').safeParse({
        ...fields,
        firstName: 'Test',
        lastName: 'Mechanic',
        contactNumber: '+639171234567',
      }).success,
    ).toBe(true);
  });
});
