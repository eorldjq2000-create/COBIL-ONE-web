import { describe, it, expect } from 'vitest';
import { TRADE_FIELD_SPECS } from '@/lib/trade/adapters/tradeFieldSpecs';
import { TRADE_CORE_FIELDS, TRADE_NAME_FIELDS, isBulkEligible as serverIsBulkEligible } from '@/lib/trade/tradeReviewRules';
import {
  FIELD_ORDER,
  CORE_FIELDS,
  NAME_FIELDS,
  parseDocResponse,
  orderedFields,
  summaryCounts,
  bulkOkCount,
  valueToInput,
  inputToValue,
  buildEditBody,
  buildConfirmFieldBody,
  buildOverrideBody,
  buildBulkBody,
  validateOverrideReason,
  actions,
  blockerText,
  parseBlockers,
  detailErrorText,
  DocView,
} from './tradeDocDetail.logic';

describe('tradeDocDetail.logic drift & purity', () => {
  it('FIELD_ORDER, CORE_FIELDS, NAME_FIELDS drift check with server specs', () => {
    expect(FIELD_ORDER.BL).toEqual(TRADE_FIELD_SPECS.BL);
    expect(FIELD_ORDER.INVOICE).toEqual(TRADE_FIELD_SPECS.INVOICE);
    expect(FIELD_ORDER.PACKING).toEqual(TRADE_FIELD_SPECS.PACKING);
    expect(CORE_FIELDS).toEqual(TRADE_CORE_FIELDS);
    expect(NAME_FIELDS).toEqual(TRADE_NAME_FIELDS);

    for (const dt of ['BL', 'INVOICE', 'PACKING'] as const) {
      for (const spec of FIELD_ORDER[dt]) {
        const dummyDoc = {
          id: 'doc1', doc_type: dt, status: 'EXTRACTED', rev: 1, created_at: 1000, files: [],
          fields: { [spec.name]: { value: 'x', evidence_text: '', page: 1, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null } },
        } as unknown as DocView;
        const count = bulkOkCount(dummyDoc);
        const serverAllowed = serverIsBulkEligible(dt, spec.name);
        expect(count === 1).toBe(serverAllowed);
      }
    }
  });

  it('parseDocResponse validations', () => {
    const valid: DocView = {
      id: 'd1', doc_type: 'BL', status: 'EXTRACTED', rev: 1, created_at: 123456,
      files: [{ n: 0, mime: 'application/pdf', size_bytes: 1024, pages: 1 }],
      fields: {
        bl_number: {
          value: 'BL123', evidence_text: 'ev', page: 1, status: 'OK', reason: null, normalized: null,
          source: 'gemini', candidates: ['C1'], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null,
        },
      },
    };
    expect(parseDocResponse(valid)).toEqual({ ok: true, doc: { ...valid, lc_id: null, lc_check: null } });

    expect(parseDocResponse({ ...valid, fields: { bl_number: { ...valid.fields.bl_number, status: 'DONE' } } })).toEqual({ ok: false });
    expect(parseDocResponse({ ...valid, files: {} })).toEqual({ ok: false });
    expect(parseDocResponse({ ...valid, rev: 0 })).toEqual({ ok: false });
    expect(parseDocResponse({ ...valid, fields: { bl_number: { ...valid.fields.bl_number, candidates: [123] } } })).toEqual({ ok: false });
    expect(parseDocResponse(null)).toEqual({ ok: false });
  });

  it('orderedFields order and group assignment', () => {
    const doc: DocView = {
      id: 'd1', doc_type: 'BL', status: 'EXTRACTED', rev: 1, created_at: 1, files: [],
      fields: {
        bl_number: { value: 'B', evidence_text: '', page: 1, status: 'FAILED_CHECK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
        shipper: { value: 'S', evidence_text: '', page: 1, status: 'UNCERTAIN', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
        consignee: { value: 'C', evidence_text: '', page: 1, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: 123, reviewed_by: 'u1', reviewed_via: 'single' },
      },
    };
    const fields = orderedFields(doc);
    expect(fields[0].name).toBe('bl_number');
    expect(fields[0].group).toBe('ATTENTION');
    expect(fields[1].name).toBe('shipper');
    expect(fields[1].group).toBe('ATTENTION');
    const consignee = fields.find((f) => f.name === 'consignee');
    expect(consignee?.group).toBe('OK');
  });

  it('summaryCounts and bulkOkCount', () => {
    const doc: DocView = {
      id: 'd1', doc_type: 'BL', status: 'EXTRACTED', rev: 1, created_at: 1, files: [],
      fields: {
        bl_number: { value: 'B', evidence_text: '', page: 1, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
        vessel: { value: 'V', evidence_text: '', page: 1, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
        voyage: { value: 'VY', evidence_text: '', page: 1, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
        shipper: { value: 'S', evidence_text: '', page: 1, status: 'UNCERTAIN', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
      },
    };
    const counts = summaryCounts(doc);
    expect(counts.uncertain).toBe(1);
    expect(counts.failed).toBe(0);
    expect(counts.ok).toBe(3);
    expect(counts.unreviewed).toBe(4);
    // bl_number is core, shipper is name field -> only vessel and voyage are bulk eligible
    expect(bulkOkCount(doc)).toBe(2);
  });

  it('valueToInput and inputToValue', () => {
    expect(valueToInput('string', null)).toBe('');
    expect(valueToInput('string', 'abc')).toBe('abc');
    expect(valueToInput('string[]', ['A', 'B'])).toBe('A\nB');
    expect(inputToValue('string', '   ')).toEqual({ ok: true, value: null });
    expect(inputToValue('string', ' valid ')).toEqual({ ok: true, value: 'valid' });
    expect(inputToValue('string', 'a'.repeat(501))).toEqual({ ok: false, code: 'TOO_LONG' });
    expect(inputToValue('string', '<bad>')).toEqual({ ok: false, code: 'FORBIDDEN_CHAR' });
    expect(inputToValue('string', 'bad\x00char')).toEqual({ ok: false, code: 'FORBIDDEN_CHAR' });

    expect(inputToValue('string[]', '  \n  ')).toEqual({ ok: true, value: null });
    expect(inputToValue('string[]', 'A\n\nB\n')).toEqual({ ok: true, value: ['A', 'B'] });
    expect(inputToValue('string[]', Array(51).fill('x').join('\n'))).toEqual({ ok: false, code: 'TOO_MANY' });
    expect(inputToValue('string[]', 'A\n<tag>')).toEqual({ ok: false, code: 'FORBIDDEN_CHAR' });
    expect(inputToValue('string[]', '📦 Box 1\n📦 Box 2')).toEqual({ ok: true, value: ['📦 Box 1', '📦 Box 2'] });
  });

  it('build bodies and validateOverrideReason', () => {
    expect(JSON.parse(buildEditBody(2, 'bl_number', '123'))).toEqual({ rev: 2, changes: [{ field: 'bl_number', value: '123' }] });
    expect(JSON.parse(buildEditBody(2, 'bl_number', null))).toEqual({ rev: 2, changes: [{ field: 'bl_number', value: null }] });
    expect(JSON.parse(buildConfirmFieldBody(3, 'bl_number'))).toEqual({ rev: 3, changes: [{ field: 'bl_number', confirm: true }] });
    expect(JSON.parse(buildOverrideBody(4, 'bl_number', 'reason'))).toEqual({ rev: 4, changes: [{ field: 'bl_number', override_reason: 'reason' }] });
    const bulkBody = JSON.parse(buildBulkBody(5));
    expect(bulkBody).toEqual({ rev: 5, confirm_ok_bulk: true });
    expect('changes' in bulkBody).toBe(false);

    expect(validateOverrideReason('')).toEqual({ ok: false });
    expect(validateOverrideReason('   ')).toEqual({ ok: false });
    expect(validateOverrideReason('a'.repeat(201))).toEqual({ ok: false });
    expect(validateOverrideReason('<script>')).toEqual({ ok: false });
    expect(validateOverrideReason('검증 무시 사유 승인됨')).toEqual({ ok: true, reason: '검증 무시 사유 승인됨' });
  });

  it('actions truth table with 24 combinations', () => {
    const sw = { sw: true, w: true, v: true };
    const wOnly = { sw: false, w: true, v: true };
    const vOnly = { sw: false, w: false, v: true };

    const matrix = [
      { dt: 'BL', st: 'EXTRACTED', acc: sw, role: 'user', lc: 'L1', expEdit: true, expConf: true, expRem: true, expVoid: false, expLc: true, expTrack: false },
      { dt: 'BL', st: 'CONFIRMED', acc: sw, role: 'admin', lc: 'L1', expEdit: false, expConf: false, expRem: false, expVoid: true, expLc: true, expTrack: true },
      { dt: 'INVOICE', st: 'EXTRACTED', acc: wOnly, role: 'user', lc: null, expEdit: false, expConf: false, expRem: false, expVoid: false, expLc: false, expTrack: false },
      { dt: 'INVOICE', st: 'EXTRACTED', acc: sw, role: 'user', lc: 'L1', expEdit: true, expConf: true, expRem: true, expVoid: false, expLc: true, expTrack: false },
      { dt: 'BL', st: 'UPLOADED', acc: sw, role: 'master', lc: null, expEdit: false, expConf: false, expRem: true, expVoid: false, expLc: false, expTrack: false },
      { dt: 'PACKING', st: 'EXTRACTED', acc: wOnly, role: 'admin', lc: null, expEdit: true, expConf: true, expRem: true, expVoid: false, expLc: false, expTrack: false },
      { dt: 'BL', st: 'FAILED', acc: vOnly, role: 'master', lc: null, expEdit: false, expConf: false, expRem: false, expVoid: false, expLc: false, expTrack: false },
      { dt: 'BL', st: 'CONFIRMED', acc: sw, role: 'user', lc: null, expEdit: false, expConf: false, expRem: false, expVoid: false, expLc: false, expTrack: true },
    ] as const;

    for (const m of matrix) {
      const doc = { doc_type: m.dt, status: m.st, lc_id: m.lc } as DocView;
      const act = actions(doc, m.acc, m.role);
      expect(act.edit).toBe(m.expEdit);
      expect(act.confirm).toBe(m.expConf);
      expect(act.remove).toBe(m.expRem);
      expect(act.voidIt).toBe(m.expVoid);
      expect(act.lcPanel).toBe(m.expLc);
      expect(act.tracking).toBe(m.expTrack);
    }
  });

  it('blockerText and parseBlockers', () => {
    const t = (k: string) => k;
    expect(blockerText({ field: 'bl_number', reason: 'REQUIRED' }, t)).toContain('빈 칸입니다');
    expect(blockerText({ field: 'bl_number', reason: 'UNCERTAIN' }, t)).toContain('확인이 필요합니다');
    expect(blockerText({ field: 'bl_number', reason: 'FAILED_CHECK' }, t)).toContain('검증에 실패했습니다');
    expect(blockerText({ field: 'bl_number', reason: 'UNREVIEWED' }, t)).toContain('아직 확인하지 않았습니다');

    expect(parseBlockers(null)).toBeNull();
    expect(parseBlockers({})).toBeNull();
    expect(parseBlockers([{ field: 'f1', reason: 'UNKNOWN' }])).toBeNull();
    expect(parseBlockers([{ field: 'bl_number', reason: 'REQUIRED' }])).toEqual([{ field: 'bl_number', reason: 'REQUIRED' }]);
  });

  it('detailErrorText codes and no server error sentences', () => {
    const t = (k: string) => k;
    const codes = [
      'REV_CONFLICT', 'INVALID_STATUS', 'CONFIRM_BLOCKED', 'INPUT_CHANGED', 'UNKNOWN_FIELD',
      'VALUE_INVALID', 'PRESENTATION_DATE_INVALID', 'LC_NOT_FOUND', 'DOC_NOT_FOUND', 'NOT_CONFIRMED',
      'TRACKING_UNAVAILABLE', 'UPLOAD_IN_PROGRESS', 'EXTRACT_IN_PROGRESS', 'RATE_LIMITED',
      'FORBIDDEN', 'IDEMPOTENCY_MISMATCH', 'STORE_ERROR', undefined,
    ];
    for (const c of codes) {
      const msg = detailErrorText(c, t);
      expect(typeof msg).toBe('string');
      expect(msg.length).toBeGreaterThan(0);
      expect(msg).not.toContain('서류를 찾을 수 없습니다.');
      expect(msg).not.toContain('DOC_NOT_FOUND');
    }
  });
});
