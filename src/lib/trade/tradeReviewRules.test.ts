import { describe, it, expect } from 'vitest';
import {
  ReviewDocType,
  TRADE_CORE_FIELDS,
  TRADE_NAME_FIELDS,
  isBulkEligible,
  isEmptyValue,
  humanEvidence,
  computeBlockers,
} from './tradeReviewRules';
import { allowedFieldNames, TRADE_FIELD_SPECS } from './adapters/tradeFieldSpecs';
import { StoredField } from '@/services/trade/tradeFieldStore';

function makeField(overrides: Partial<StoredField> = {}): StoredField {
  return {
    value: 'sample', evidence_text: 'sample', page: 1, status: 'OK', reason: null,
    normalized: 'sample', source: 'gemini', candidates: [], override_reason: null,
    reviewed_by: 'u1', reviewed_at: 1000, reviewed_via: 'single', ...overrides,
  };
}

describe('tradeReviewRules', () => {
  it('ensures all TRADE_CORE_FIELDS and TRADE_NAME_FIELDS exist in allowedFieldNames', () => {
    const types: ReviewDocType[] = ['BL', 'INVOICE', 'PACKING'];
    for (const t of types) {
      const allowed = allowedFieldNames(t);
      for (const core of TRADE_CORE_FIELDS[t]) expect(allowed).toContain(core);
      for (const name of TRADE_NAME_FIELDS[t]) expect(allowed).toContain(name);
    }
  });

  it('evaluates isBulkEligible correctly', () => {
    expect(isBulkEligible('BL', 'vessel')).toBe(true);
    expect(isBulkEligible('BL', 'package_unit')).toBe(true);
    expect(isBulkEligible('BL', 'bl_number')).toBe(false);
    expect(isBulkEligible('BL', 'shipper')).toBe(false);
    expect(isBulkEligible('BL', 'gross_weight_kg')).toBe(false);
    expect(isBulkEligible('PACKING', 'packages_total')).toBe(true);
    expect(isBulkEligible('PACKING', 'gross_weight_kg')).toBe(false);
  });

  it('evaluates isEmptyValue accurately', () => {
    expect(isEmptyValue(null)).toBe(true);
    expect(isEmptyValue(undefined)).toBe(true);
    expect(isEmptyValue('')).toBe(true);
    expect(isEmptyValue('   ')).toBe(true);
    expect(isEmptyValue([])).toBe(true);
    expect(isEmptyValue(0)).toBe(false);
    expect(isEmptyValue('0')).toBe(false);
    expect(isEmptyValue([''])).toBe(false);
    expect(isEmptyValue(false)).toBe(false);
  });

  it('formats humanEvidence properly', () => {
    expect(humanEvidence('simple text')).toBe('simple text');
    expect(humanEvidence(['A', 'B', null])).toBe('A B ');
    expect(humanEvidence([{ a: 1 }])).toBe('[object Object]');
    expect(humanEvidence(null)).toBe('');
    expect(humanEvidence(undefined)).toBe('');
  });

  it('computes blockers: empty array when all fields are OK and reviewed', () => {
    const blSpecs = TRADE_FIELD_SPECS.BL;
    const fields: Record<string, StoredField> = {};
    for (const s of blSpecs) fields[s.name] = makeField({ value: s.kind === 'string[]' ? ['C1'] : 'V' });
    expect(computeBlockers('BL', fields)).toEqual([]);
  });

  it('computes blockers: UNREVIEWED when all fields OK but reviewed_at is null', () => {
    const fields: Record<string, StoredField> = {
      bl_number: makeField({ reviewed_at: null }),
      shipper: makeField({ reviewed_at: null }),
    };
    expect(computeBlockers('BL', fields).some((b) => b.field === 'bl_number' && b.reason === 'UNREVIEWED')).toBe(true);
  });

  it('computes blockers: REQUIRED when required field is missing from fields dictionary', () => {
    const blockers = computeBlockers('BL', {});
    const requiredSpecs = TRADE_FIELD_SPECS.BL.filter((s) => s.required);
    expect(blockers.length).toBe(requiredSpecs.length);
    for (const b of blockers) expect(b.reason).toBe('REQUIRED');
  });

  it('computes blockers: REQUIRED when required field value is empty string even if status is OK', () => {
    const fields = { bl_number: makeField({ value: '' }) };
    expect(computeBlockers('BL', fields).find((b) => b.field === 'bl_number')).toEqual({ field: 'bl_number', reason: 'REQUIRED' });
  });

  it('computes blockers: FAILED_CHECK with and without override_reason', () => {
    let fields: Record<string, StoredField> = { vessel: makeField({ status: 'FAILED_CHECK', override_reason: null }) };
    expect(computeBlockers('BL', fields).find((b) => b.field === 'vessel')).toEqual({ field: 'vessel', reason: 'FAILED_CHECK' });

    fields = { vessel: makeField({ status: 'FAILED_CHECK', override_reason: '   ' }) };
    expect(computeBlockers('BL', fields).find((b) => b.field === 'vessel')).toEqual({ field: 'vessel', reason: 'FAILED_CHECK' });

    fields = { vessel: makeField({ status: 'FAILED_CHECK', override_reason: 'Valid override', reviewed_at: 1234 }) };
    expect(computeBlockers('BL', fields).find((b) => b.field === 'vessel')).toBeUndefined();

    fields = { vessel: makeField({ status: 'FAILED_CHECK', override_reason: 'Valid override', reviewed_at: null }) };
    expect(computeBlockers('BL', fields).find((b) => b.field === 'vessel')).toEqual({ field: 'vessel', reason: 'UNREVIEWED' });
  });

  it('computes blockers: UNCERTAIN blocker even if reviewed_at is set', () => {
    const fields = { vessel: makeField({ status: 'UNCERTAIN', reviewed_at: 1234 }) };
    expect(computeBlockers('BL', fields).find((b) => b.field === 'vessel')).toEqual({ field: 'vessel', reason: 'UNCERTAIN' });
  });

  it('computes blockers: only the first matching reason per field when multiple apply', () => {
    // Required + empty + UNCERTAIN + not reviewed -> REQUIRED should take precedence
    const fields: Record<string, StoredField> = {
      bl_number: makeField({
        value: '',
        status: 'UNCERTAIN',
        reviewed_at: null,
      }),
    };
    const blockers = computeBlockers('BL', fields);
    expect(blockers.find((b) => b.field === 'bl_number')).toEqual({
      field: 'bl_number',
      reason: 'REQUIRED',
    });
  });

  it('returns blockers sorted by field ascending', () => {
    const fields: Record<string, StoredField> = {
      vessel: makeField({ status: 'UNCERTAIN' }),
      bl_number: makeField({ status: 'UNCERTAIN' }),
      consignee: makeField({ status: 'UNCERTAIN' }),
    };
    const blockers = computeBlockers('BL', fields);
    const names = blockers.map((b) => b.field);
    const sorted = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sorted);
  });

  it('checks INVOICE and PACKING required lists separately', () => {
    const invoiceBlockers = computeBlockers('INVOICE', {});
    const invoiceReq = TRADE_FIELD_SPECS.INVOICE.filter((s) => s.required).map((s) => s.name);
    expect(invoiceBlockers.map((b) => b.field).sort()).toEqual(invoiceReq.sort());

    const packingBlockers = computeBlockers('PACKING', {});
    const packingReq = TRADE_FIELD_SPECS.PACKING.filter((s) => s.required).map((s) => s.name);
    expect(packingBlockers.map((b) => b.field).sort()).toEqual(packingReq.sort());
  });
});
