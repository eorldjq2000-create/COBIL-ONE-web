import { describe, it, expect } from 'vitest';
import { ALLOWED_KILL_SWITCH_KEYS, defaultSwitches } from './killSwitches';

describe('Kill Switches Integrations (C-ADM1)', () => {
  it('1: should include public_api and customer_webhook in ALLOWED_KILL_SWITCH_KEYS', () => {
    expect(ALLOWED_KILL_SWITCH_KEYS).toContain('public_api');
    expect(ALLOWED_KILL_SWITCH_KEYS).toContain('customer_webhook');
    expect(ALLOWED_KILL_SWITCH_KEYS).toHaveLength(8);
  });

  it('2: defaultSwitches should have public_api and customer_webhook as false, and others as true', () => {
    const defaults = defaultSwitches();
    expect(defaults.public_api).toBe(false);
    expect(defaults.customer_webhook).toBe(false);

    expect(defaults.ml_demand_sensing).toBe(true);
    expect(defaults.dhl_tracking).toBe(true);
    expect(defaults.popbill_tax).toBe(true);
    expect(defaults.codef_finance).toBe(true);
    expect(defaults.document_ai_ocr).toBe(true);

    const keys = Object.keys(defaults);
    expect(keys).toHaveLength(8);
  });

  it('3: each key in defaultSwitches should be in ALLOWED_KILL_SWITCH_KEYS', () => {
    const defaults = defaultSwitches();
    for (const key of Object.keys(defaults)) {
      expect(ALLOWED_KILL_SWITCH_KEYS).toContain(key);
    }
  });
});
