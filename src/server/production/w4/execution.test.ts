import { describe, expect, it } from 'vitest';
import { validateCompletion, completeSchema } from './execution';
import { bomRoutingSchema } from './bomRouting';
import { forecastMpsSchema } from './forecastMps';
import { equipmentSchema } from './equipment';
import { materialSchema } from './materials';
import { outputSchema } from './output';
import { uuid, date, version, positive } from './schema';

const id = '12345678-1234-4123-8123-123456789abc';

describe('W4 strict production inputs and exact quantities', () => {
  it('checks yield using exact decimals, excluding byproducts from the planned output', () => {
    expect(() => validateCompletion({ planned: '10.000001', good: '9.000001',
      scrap: '1', yield_rate: '0.9' })).not.toThrow();
    expect(() => validateCompletion({ planned: '10', good: '8.999999',
      scrap: '1.000001', yield_rate: '0.9' })).toThrow();
  });
  it.each(['-1', ' 1', '1 ', '1e2', 'NaN', '0.0000001', '', '999999999999999'])('rejects unsafe quantity %s', (value) => {
    expect(positive.safeParse(value).success).toBe(false);
    expect(() => validateCompletion({ planned: '10', good: '11', scrap: value, yield_rate: '1' })).toThrow();
  });
  it('rejects negative scrap even when its total equals the plan', () => {
    expect(() => validateCompletion({ planned: '10', good: '11', scrap: '-1', yield_rate: '1' })).toThrow();
    expect(() => validateCompletion({ planned: '10', good: '10', scrap: '0', yield_rate: '1.000001' })).toThrow();
  });
  it.each(['HQ', 'ALL', 'a,b', '%2C', '', null, ' '])('rejects UUID substitute %s', (value) => {
    expect(uuid.safeParse(value).success).toBe(false);
  });
  it('canonicalizes UUIDs and rejects invalid calendar days and versions', () => {
    expect(uuid.parse(id.toUpperCase())).toBe(id);
    for (const value of ['2026-02-29', '2026-13-01', '2026-11-31', '0000-01-01', ' 2026-01-01']) {
      expect(date.safeParse(value).success).toBe(false);
    }
    expect(date.safeParse('2028-02-29').success).toBe(true);
    for (const value of ['0', '-1', '01', '9223372036854775808', Number.MAX_SAFE_INTEGER + 1]) {
      expect(version.safeParse(value).success).toBe(false);
    }
  });
  it('does not allow client assertions of source, stock movement, company or status', () => {
    expect(completeSchema.safeParse({ row_version: '1', completed_on: '2026-11-09', status: 'COMPLETED' }).success).toBe(false);
    const input = { action: 'record', id, production_order_id: id, order_row_version: '1',
      item_id: id, warehouse_id: id, location_id: id, lot_id: null, serial_id: null, quantity: '1', occurred_on: '2026-11-09' };
    expect(materialSchema.safeParse(input).success).toBe(true);
    expect(materialSchema.safeParse({ ...input, stock_movement_id: id }).success).toBe(false);
    expect(materialSchema.safeParse({ ...input, reverses_id: id }).success).toBe(false);
    expect(outputSchema.safeParse({ ...input, output_type: 'PRODUCT', company_id: id }).success).toBe(false);
  });
  it('requires row UUIDs, valid precision, bounded horizons and explicit asset relationships', () => {
    expect(bomRoutingSchema.safeParse({ action: 'save_bom', id, item_id: id, revision: '1',
      valid_from: '2026-11-09', valid_to: '2026-11-08', yield_rate: '1', components: [] }).success).toBe(false);
    expect(forecastMpsSchema.safeParse({ action: 'save_mps', id, version_no: '1',
      horizon_start: '2026-01-01', horizon_end: '2028-01-01', items: [] }).success).toBe(false);
    expect(equipmentSchema.safeParse({ action: 'save_plan', id, equipment_id: id, tooling_id: id,
      cycle_type: 'DAYS', cycle_value: '1', next_due_at: null }).success).toBe(false);
    expect(equipmentSchema.safeParse({ action: 'save_tooling', id, code: 'T', name: 'T',
      life_shots: '1', current_shots: '2' }).success).toBe(false);
    expect(equipmentSchema.safeParse({ action: 'save_plan', id, equipment_id: id, tooling_id: null,
      cycle_type: 'DAYS', cycle_value: '0.000001', next_due_at: null }).success).toBe(false);
  });
});
