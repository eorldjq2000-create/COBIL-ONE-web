import { describe, it, expect } from 'vitest';
import { emptyLcForm, rowToForm, validateLcForm, buildLcPatch, lcFieldLabel, LcFormValues, LcRow } from './lcForm.logic';
import { parseLcCreate } from '@/lib/trade/lcInput';

const t = (k: string) => k;

function filled(over: Partial<LcFormValues> = {}): LcFormValues {
  return {
    ...emptyLcForm(),
    lc_number: ' m12ab-34/5 ', issuing_bank: 'KEB Hana', applicant: 'ACME Co', beneficiary: 'Cobil Ltd',
    port_of_loading: 'BUSAN', port_of_discharge: 'LOS ANGELES',
    latest_shipment_date: '2026-12-10', expiry_date: '2026-12-31', amount: '12,500.50', currency: 'usd',
    ...over,
  };
}

const row: LcRow = {
  id: 'lc1', rev: 3, lc_number: 'M12AB', issuing_bank: 'KEB Hana', applicant: 'ACME Co', beneficiary: 'Cobil Ltd',
  port_of_loading: { name: 'BUSAN', locode: 'KRPUS' }, port_of_discharge: { name: 'LOS ANGELES', locode: 'USLAX' },
  latest_shipment_date: '2026-12-10', expiry_date: '2026-12-31', presentation_days: 21, max_weight_kg: null,
  amount: '12500.50', currency: 'USD', tolerance_pct: 0, partial_shipment: null, bank_holidays: [], memo: '',
};

describe('lcForm.logic', () => {
  it('validates a filled form, normalises values and fills defaults the server also uses', () => {
    const res = validateLcForm(filled({ presentation_days: '', tolerance_pct: '', bank_holidays: '2026-12-25, 2026-12-01\n2026-12-25' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.body.lc_number).toBe('M12AB-34/5');
    expect(res.body.amount).toBe('12500.50');
    expect(res.body.currency).toBe('USD');
    expect(res.body.presentation_days).toBe(21);
    expect(res.body.tolerance_pct).toBe(0);
    expect(res.body.max_weight_kg).toBeNull();
    expect(res.body.partial_shipment).toBeNull();
    expect(res.body.bank_holidays).toEqual(['2026-12-01', '2026-12-25']);
  });

  it('produces a body the server parser accepts unchanged', () => {
    const res = validateLcForm(filled({ max_weight_kg: '1500.5', tolerance_pct: '5.25', partial_shipment: 'ALLOWED', memo: 'note' }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const parsed = parseLcCreate(res.body);
    expect(parsed.lc_number).toBe(res.body.lc_number);
    expect(parsed.max_weight_kg).toBe(1500.5);
    expect(parsed.tolerance_pct).toBe(5.25);
    expect(parsed.partial_shipment).toBe('ALLOWED');
  });

  it('flags each invalid field', () => {
    const res = validateLcForm(filled({
      lc_number: '-bad', issuing_bank: '', applicant: 'a<b', amount: '0', currency: 'US', presentation_days: '61',
      tolerance_pct: '10.5', max_weight_kg: '-1', bank_holidays: '2026-02-30', expiry_date: '2026-13-01', memo: 'x'.repeat(501),
    }));
    expect(res.ok).toBe(false);
    if (res.ok) return;
    for (const f of ['lc_number', 'issuing_bank', 'applicant', 'amount', 'currency', 'presentation_days',
      'tolerance_pct', 'max_weight_kg', 'bank_holidays', 'expiry_date', 'memo']) {
      expect(res.errors).toHaveProperty(f, true);
    }
    expect(res.errors.beneficiary).toBeUndefined();
  });

  it('rejects a shipment date after the expiry date', () => {
    const res = validateLcForm(filled({ latest_shipment_date: '2027-01-02' }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors.latest_shipment_date).toBe(true);
  });

  it('round-trips a stored row into the form and builds no patch when nothing changed', () => {
    const v = validateLcForm(rowToForm(row));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(buildLcPatch(row, v.body)).toBeNull();
  });

  it('patch carries rev and only changed fields, never lc_number', () => {
    const v = validateLcForm({ ...rowToForm(row), lc_number: 'OTHER', memo: 'changed', port_of_loading: 'INCHEON', bank_holidays: '2026-12-25' });
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(buildLcPatch(row, v.body)).toEqual({ rev: 3, memo: 'changed', port_of_loading: 'INCHEON', bank_holidays: ['2026-12-25'] });
  });

  it('labels every server field and falls back for unknown ones', () => {
    expect(lcFieldLabel('issuing_bank', t)).toBe('개설 은행');
    expect(lcFieldLabel('client_id', t)).toBe('입력값');
  });
});
