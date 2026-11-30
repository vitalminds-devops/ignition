import { describe, expect, it } from 'vitest';
import { getEnvironmentLabel } from './environment';

describe('getEnvironmentLabel', () => {
  it.each([
    ['staging.vms.example.com', 'Staging'],
    ['dev.vms.example.com', 'Dev'],
    ['localhost:3000', 'Dev'],
    ['127.0.0.1:3000', 'Dev'],
    ['vms.example.com', null],
    [null, null],
  ])('labels %s as %s', (host, label) => {
    expect(getEnvironmentLabel(host)).toBe(label);
  });
});
