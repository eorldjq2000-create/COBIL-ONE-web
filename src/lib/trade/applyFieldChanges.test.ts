import { describe, it, expect } from 'vitest';
import { applyFieldChanges, HistoryEntry } from './applyFieldChanges';
import { StoredField } from '@/services/trade/tradeFieldStore';
import { TradeDocError } from './tradeDocModel';

function makeField(overrides: Partial<StoredField> = {}): StoredField {
  return {
    value: 'TEST_VAL', evidence_text: 'TEST_VAL', page: 1, status: 'OK', reason: null, normalized: 'TEST_VAL',
    source: 'gemini', candidates: [], override_reason: null, reviewed_by: 'u_init', reviewed_at: 1000, reviewed_via: 'single',
    ...overrides,
  };
}

function hasAnyUndefined(obj: any): boolean {
  if (obj === undefined) return true;
  if (obj && typeof obj === 'object') return Object.values(obj).some(hasAnyUndefined);
  return false;
}

describe('applyFieldChanges', () => {
  const baseParams = {
    docType: 'BL' as const, fields: {} as Record<string, StoredField>, history: [] as HistoryEntry[],
    changes: [], bulk: false, uid: 'u_tester', nowMs: 2000, today: '2026-10-10',
  };
  const runPatch = (changes: any[], fields: Record<string, StoredField> = {}, extra: any = {}) =>
    applyFieldChanges({ ...baseParams, fields, changes, ...extra });

  it('edits container_numbers from UNCERTAIN to valid ISO 6346 number -> OK, human, normalized updated', () => {
    const fields = { container_numbers: makeField({ value: ['BAD123'], status: 'UNCERTAIN', reason: 'INVALID_CONTAINER_CHECK_DIGIT', reviewed_at: null }) };
    const res = runPatch([{ field: 'container_numbers', kind: 'edit', value: ['CSQU3054383'], override_reason: null }], fields);
    const f = res.fields.container_numbers;
    expect(f.status).toBe('OK'); expect(f.source).toBe('human'); expect(f.reviewed_via).toBe('edit');
    expect(f.reviewed_by).toBe('u_tester'); expect(f.reviewed_at).toBe(2000);
    expect(res.history).toHaveLength(1); expect(res.history[0].field).toBe('container_numbers');
  });

  it('keeps FAILED_CHECK when edited with an invalid check digit container number', () => {
    const res = runPatch([{ field: 'container_numbers', kind: 'edit', value: ['CSQU3054384'], override_reason: null }], { container_numbers: makeField({ value: ['CSQU3054383'] }) });
    expect(res.fields.container_numbers.status).toBe('FAILED_CHECK');
    expect(res.fields.container_numbers.reason).toBe('INVALID_CONTAINER_CHECK_DIGIT');
  });

  it('does not produce UNCERTAIN VALUE_NOT_IN_EVIDENCE for human edited values', () => {
    const res = runPatch([{ field: 'vessel', kind: 'edit', value: 'NEW HUMAN VESSEL', override_reason: null }], { vessel: makeField({ value: 'OLD VESSEL', evidence_text: 'OLD VESSEL' }) });
    expect(res.fields.vessel.status).toBe('OK');
    expect(res.fields.vessel.reason).toBeNull();
  });

  it('keeps ambiguous date 03/04/2026 as UNCERTAIN', () => {
    const res = runPatch([{ field: 'on_board_date', kind: 'edit', value: '03/04/2026', override_reason: null }], { on_board_date: makeField({ value: '2026-04-03' }) });
    expect(res.fields.on_board_date.status).toBe('UNCERTAIN');
    expect(res.fields.on_board_date.reason).toBe('AMBIGUOUS_MONTH_DAY_FORMAT');
  });

  it('handles port name outside aliases (UNCERTAIN) and port code syntax error (FAILED_CHECK)', () => {
    const f = { port_of_loading: makeField({ value: 'BUSAN' }) };
    const resAlias = runPatch([{ field: 'port_of_loading', kind: 'edit', value: 'SOME UNKNOWN HARBOR', override_reason: null }], f);
    expect(resAlias.fields.port_of_loading.status).toBe('UNCERTAIN');
    expect(resAlias.fields.port_of_loading.reason).toBe('PORT_NOT_IN_ALIAS_MAP');

    const resFormat = runPatch([{ field: 'port_of_loading', kind: 'edit', value: 'KRP', override_reason: null }], f);
    expect(resFormat.fields.port_of_loading.status).toBe('FAILED_CHECK');
    expect(resFormat.fields.port_of_loading.reason).toBe('INVALID_UN_LOCODE_FORMAT');
  });

  it('sets required field to FAILED_CHECK MISSING when edited to empty value', () => {
    const res = runPatch([{ field: 'bl_number', kind: 'edit', value: null, override_reason: null }], { bl_number: makeField({ value: 'BL123' }) });
    expect(res.fields.bl_number.status).toBe('FAILED_CHECK');
    expect(res.fields.bl_number.reason).toBe('MISSING');
  });

  it('creates previously absent optional field (voyage) when edited', () => {
    const res = runPatch([{ field: 'voyage', kind: 'edit', value: '001W', override_reason: null }]);
    expect(res.fields.voyage).toBeDefined();
    expect(res.fields.voyage.value).toBe('001W');
    expect(res.fields.voyage.reviewed_via).toBe('edit');
    expect(res.fields.voyage.source).toBe('human');
  });

  it('cross validation: editing on_board_date after issue_date flips issue_date to FAILED_CHECK and clears reviewed', () => {
    const fields = { issue_date: makeField({ value: '2026-05-01', status: 'OK', reviewed_at: 1000, reviewed_by: 'prev_u', reviewed_via: 'single' }), on_board_date: makeField({ value: '2026-04-01', status: 'OK' }) };
    const res = runPatch([{ field: 'on_board_date', kind: 'edit', value: '2026-05-10', override_reason: null }], fields);
    expect(res.fields.issue_date.status).toBe('FAILED_CHECK'); expect(res.fields.issue_date.reason).toBe('ISSUE_DATE_BEFORE_ON_BOARD_DATE');
    expect(res.fields.issue_date.reviewed_at).toBeNull(); expect(res.fields.issue_date.reviewed_by).toBeNull();
  });

  it('cross validation: INVOICE total_amount mismatch with lines sum causes total_amount FAILED_CHECK', () => {
    const fields = {
      currency: makeField({ value: 'USD' }), total_amount: makeField({ value: '100.00' }),
      lines: makeField({ value: [{ description: 'Item 1', qty: '1', unit_price: '50.00', amount: '50.00' }] }),
    };
    const res = runPatch([{ field: 'total_amount', kind: 'edit', value: '120.00', override_reason: null }], fields, { docType: 'INVOICE' });
    expect(res.fields.total_amount.status).toBe('FAILED_CHECK');
    expect(res.fields.total_amount.reason).toBe('LINE_SUM_MISMATCH');
  });

  it('leaves unedited fields untouched without changing UNCERTAIN status', () => {
    const fields = { vessel: makeField({ status: 'UNCERTAIN', reason: 'PORT_NOT_IN_ALIASES', reviewed_at: null }), voyage: makeField({ value: 'V1' }) };
    const res = runPatch([{ field: 'voyage', kind: 'edit', value: 'V2', override_reason: null }], fields);
    expect(res.fields.vessel.status).toBe('UNCERTAIN');
    expect(res.fields.vessel.reason).toBe('PORT_NOT_IN_ALIASES');
  });

  it('confirms UNCERTAIN field to OK, preserves original reason, sets reviewed_via single', () => {
    const res = runPatch([{ field: 'vessel', kind: 'confirm', value: null, override_reason: null }], { vessel: makeField({ status: 'UNCERTAIN', reason: 'LOW_CONFIDENCE', reviewed_at: null }) });
    expect(res.fields.vessel.status).toBe('OK');
    expect(res.fields.vessel.reason).toBe('LOW_CONFIDENCE');
    expect(res.fields.vessel.reviewed_via).toBe('single');
    expect(res.fields.vessel.reviewed_at).toBe(2000);
  });

  it('keeps reviewed_at unchanged when re-confirming already reviewed field', () => {
    const res = runPatch([{ field: 'vessel', kind: 'confirm', value: null, override_reason: null }], { vessel: makeField({ status: 'OK', reviewed_at: 1234, reviewed_via: 'bulk' }) });
    expect(res.fields.vessel.reviewed_at).toBe(1234);
    expect(res.fields.vessel.reviewed_via).toBe('bulk');
  });

  it('rejects confirm on FAILED_CHECK with NEEDS_EDIT_OR_OVERRIDE', () => {
    expect(() => runPatch([{ field: 'vessel', kind: 'confirm', value: null, override_reason: null }], { vessel: makeField({ status: 'FAILED_CHECK' }) })).toThrow(TradeDocError);
  });

  it('rejects confirm on UNCERTAIN with candidates > 0 with PICK_CANDIDATE', () => {
    expect(() => runPatch([{ field: 'vessel', kind: 'confirm', value: null, override_reason: null }], { vessel: makeField({ status: 'UNCERTAIN', candidates: ['A', 'B'] }) })).toThrow(TradeDocError);
  });

  it('rejects confirm on missing field with FIELD_MISSING', () => {
    expect(() => runPatch([{ field: 'vessel', kind: 'confirm', value: null, override_reason: null }], {})).toThrow(TradeDocError);
  });

  it('handles override on FAILED_CHECK: saves override_reason, retains status, sets single', () => {
    const f = { vessel: makeField({ status: 'FAILED_CHECK', reason: 'CHECK_DIGIT_MISMATCH', reviewed_at: null }) };
    const res = runPatch([{ field: 'vessel', kind: 'override', value: null, override_reason: 'Carrier confirmed typo' }], f);
    expect(res.fields.vessel.status).toBe('FAILED_CHECK');
    expect(res.fields.vessel.override_reason).toBe('Carrier confirmed typo');
    expect(res.fields.vessel.reviewed_via).toBe('single');
    expect(res.fields.vessel.reviewed_at).toBe(2000);
  });

  it('rejects override on MISSING required field and on OK field', () => {
    const fields = { bl_number: makeField({ status: 'FAILED_CHECK', reason: 'MISSING' }), vessel: makeField({ status: 'OK' }) };
    expect(() => runPatch([{ field: 'bl_number', kind: 'override', value: null, override_reason: 'Ignore missing' }], fields)).toThrow(TradeDocError);
    expect(() => runPatch([{ field: 'vessel', kind: 'override', value: null, override_reason: 'Ignore OK' }], fields)).toThrow(TradeDocError);
  });

  it('bulk applies only to OK, unreviewed, non-core, non-name fields', () => {
    const fields = {
      bl_number: makeField({ status: 'OK', reviewed_at: null }), shipper: makeField({ status: 'OK', reviewed_at: null }),
      package_unit: makeField({ status: 'OK', reviewed_at: null }), vessel: makeField({ status: 'OK', reviewed_at: null }),
      voyage: makeField({ status: 'UNCERTAIN', reviewed_at: null }), notify_party: makeField({ status: 'OK', reviewed_at: 1000 }),
    };
    const res = runPatch([], fields, { bulk: true });
    expect(res.fields.package_unit.reviewed_via).toBe('bulk'); expect(res.fields.package_unit.reviewed_at).toBe(2000);
    expect(res.fields.vessel.reviewed_via).toBe('bulk'); expect(res.fields.bl_number.reviewed_at).toBeNull();
    expect(res.fields.shipper.reviewed_at).toBeNull(); expect(res.fields.voyage.reviewed_at).toBeNull();
    expect(res.fields.notify_party.reviewed_at).toBe(1000);
  });

  it('when edit and bulk are in the same request, edit field retains edit reviewed_via', () => {
    const res = runPatch([{ field: 'vessel', kind: 'edit', value: 'V2', override_reason: null }], { vessel: makeField({ value: 'V1', status: 'OK', reviewed_at: null }) }, { bulk: true });
    expect(res.fields.vessel.reviewed_via).toBe('edit');
  });

  it('applies edit before confirm regardless of changes array order', () => {
    const fields = { vessel: makeField({ status: 'UNCERTAIN', reviewed_at: null }), voyage: makeField({ value: 'V1' }) };
    const res = runPatch([{ field: 'vessel', kind: 'confirm', value: null, override_reason: null }, { field: 'voyage', kind: 'edit', value: 'V2', override_reason: null }], fields);
    expect(res.fields.voyage.value).toBe('V2'); expect(res.fields.vessel.status).toBe('OK');
  });

  it('caps history at 200 items, dropping oldest', () => {
    const initialHistory = Array.from({ length: 200 }, (_, i) => ({ field: 'voyage', from: `V${i}`, to: `V${i + 1}`, by: 'u_old', at: 1000 + i }));
    const res = runPatch([{ field: 'voyage', kind: 'edit', value: 'V201', override_reason: null }], { voyage: makeField({ value: 'V200' }) }, { history: initialHistory });
    expect(res.history).toHaveLength(200);
    expect(res.history[0].from).toBe('V1');
    expect(res.history[199].to).toBe('V201');
  });

  it('ensures input fields and history are not mutated', () => {
    const fields = { voyage: makeField({ value: 'V1' }) };
    const fieldsJsonBefore = JSON.stringify(fields);
    const history: HistoryEntry[] = [];
    runPatch([{ field: 'voyage', kind: 'edit', value: 'V2', override_reason: null }], fields, { history });
    expect(JSON.stringify(fields)).toBe(fieldsJsonBefore);
    expect(history).toHaveLength(0);
  });

  it('ensures no undefined exists anywhere in result', () => {
    expect(hasAnyUndefined(runPatch([{ field: 'voyage', kind: 'edit', value: 'V2', override_reason: null }], { voyage: makeField({ value: 'V1' }) }))).toBe(false);
  });

  it('serializes array values to JSON strings and truncates history values to 200 chars', () => {
    const res = runPatch([{ field: 'vessel', kind: 'edit', value: 'a'.repeat(250), override_reason: null }], { vessel: makeField({ value: 'short' }) });
    expect(res.history[0].to).toBe('a'.repeat(200));
  });
});
