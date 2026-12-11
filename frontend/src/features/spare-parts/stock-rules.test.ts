import { describe, expect, it } from 'vitest';
import { movementBody, outstandingReturns } from './stock-rules';

const input = {
  sparePartId: 'p',
  movementDate: '2026-11-30',
  quantity: '1.25',
  unitPrice: '0.00',
  vehicleId: 'v',
  quantityChange: '-1.25',
  reason: 'Count corrected',
};

describe('stock movement forms', () => {
  it('sends only fields for the selected movement', () => {
    expect(movementBody('RECEIVED', input, '2.00').data).toEqual({
      type: 'RECEIVED',
      sparePartId: 'p',
      movementDate: '2026-11-30',
      quantity: '1.25',
      unitPrice: '0.00',
      vendorId: null,
      reference: null,
    });
  });

  it('validates the receipt quantity and price', () => {
    expect(
      movementBody(
        'RECEIVED',
        { ...input, quantity: '0.001', unitPrice: '-1' },
        '2.00',
      ).errors,
    ).toHaveProperty('unitPrice');
    expect(
      movementBody('RECEIVED', { ...input, quantity: '0.001' }, '2.00').errors,
    ).toHaveProperty('quantity');
  });

  it('rejects an issue that exceeds current stock', () => {
    expect(movementBody('ISSUED', input, '1.24').errors?.quantity).toContain(
      '1.24',
    );
  });

  it('validates the outstanding return balance for the selected vehicle', () => {
    expect(
      movementBody('RETURNED', input, '2.00', '1.24').errors?.quantity,
    ).toContain('1.24');
    expect(movementBody('RETURNED', input, '2.00', '1.25').data?.type).toBe(
      'RETURNED',
    );
  });

  it('requires an adjustment reason and a nonnegative result', () => {
    expect(
      movementBody('ADJUSTED', { ...input, reason: '' }, '1.24').errors,
    ).toMatchObject({
      reason: expect.any(String),
      quantityChange: expect.any(String),
    });
  });
});

it('combines ledger pages and only offers vehicles with outstanding stock', () => {
  const first = { id: '1', plateNumber: 'TEST 1' };
  const second = { id: '2', plateNumber: 'TEST 2' };
  expect(
    outstandingReturns([
      { type: 'ISSUED', vehicle: first, quantityChange: '-0.30' },
      { type: 'ISSUED', vehicle: second, quantityChange: '-1.00' },
      { type: 'RETURNED', vehicle: first, quantityChange: '0.10' },
      { type: 'RETURNED', vehicle: second, quantityChange: '1.00' },
    ]),
  ).toEqual([{ vehicle: first, quantity: '0.20' }]);
});
