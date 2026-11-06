import { describe, it, expect } from 'vitest';
import { getTarget } from '../../src/server/import/targets/registry';

describe('PGR2B Targets Registry', () => {
  it('registers party target with correct fields and constraints', () => {
    const target = getTarget('party');
    expect(target.type).toBe('party');
    expect(target.sourceKeyField).toBe('party_code');
    expect(target.fields.party_code.required).toBe(true);
    expect(target.fields.party_code.maxLength).toBe(50);
    expect(target.fields.legal_name.required).toBe(true);
    expect(target.fields.legal_name.maxLength).toBe(200);
    expect(target.fields.trade_name.required).toBe(false);
    expect(target.fields.tax_number.required).toBe(false);
  });

  it('registers item target with correct fields and constraints', () => {
    const target = getTarget('item');
    expect(target.type).toBe('item');
    expect(target.sourceKeyField).toBe('sku');
    expect(target.fields.sku.required).toBe(true);
    expect(target.fields.sku.maxLength).toBe(64);
    expect(target.fields.name.required).toBe(true);
    expect(target.fields.name.maxLength).toBe(200);
    expect(target.fields.base_uom_code.required).toBe(true);
    expect(target.fields.tracking_type.required).toBe(false);
  });

  it('throws error on unknown target type', () => {
    expect(() => getTarget('invalid_target')).toThrow();
  });
});
