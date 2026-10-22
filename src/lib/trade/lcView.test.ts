import { describe, it, expect } from 'vitest';
import { toLcView } from './lcView';

describe('lcView', () => {
  it('formats normal document with all fields preserved', () => {
    const raw = {
      lc_number: 'LC-001',
      issuing_bank: 'Bank A',
      applicant: 'Applicant B',
      beneficiary: 'Beneficiary C',
      client_id: 'client-1',
      port_of_loading: { name: 'Busan', locode: 'KRPUS' },
      port_of_discharge: { name: 'LA', locode: 'USLAX' },
      latest_shipment_date: '2026-11-01',
      expiry_date: '2026-11-15',
      presentation_days: 21,
      max_weight_kg: 500,
      amount: '1000.00',
      currency: 'USD',
      tolerance_pct: 5,
      partial_shipment: 'ALLOWED',
      bank_holidays: ['2026-11-05'],
      memo: 'Test memo',
      rev: 1,
      archived_at: null,
      created_at: 1000,
      created_by: 'u1',
      updated_at: 1000,
      updated_by: 'u1',
    };
    const view = toLcView('doc-1', raw);
    expect(view.id).toBe('doc-1');
    expect(view.lc_number).toBe('LC-001');
    expect(view.port_of_loading).toEqual({ name: 'Busan', locode: 'KRPUS' });
    expect(view.bank_holidays).toEqual(['2026-11-05']);
  });

  it('fills missing fields with null and empty array for holidays', () => {
    const view = toLcView('doc-2', {});
    expect(view.id).toBe('doc-2');
    expect(view.lc_number).toBeNull();
    expect(view.client_id).toBeNull();
    expect(view.bank_holidays).toEqual([]);
    expect(view.tolerance_pct).toBeNull();
    expect(view.memo).toBeNull();
  });

  it('strips branch_uid, request_hash, secret and contains no undefined', () => {
    const raw = {
      lc_number: 'LC-002',
      branch_uid: 'branch-x',
      request_hash: 'hash-abc',
      secret_field: 'secret-val',
      bank_holidays: null,
    };
    const view = toLcView('doc-3', raw);
    const jsonStr = JSON.stringify(view);
    expect(jsonStr).not.toContain('branch_uid');
    expect(jsonStr).not.toContain('request_hash');
    expect(jsonStr).not.toContain('secret_field');

    for (const [k, v] of Object.entries(view)) {
      expect(v, `field ${k} is undefined`).not.toBeUndefined();
    }
  });
});
