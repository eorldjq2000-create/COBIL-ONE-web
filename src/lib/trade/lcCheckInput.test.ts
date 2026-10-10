import { describe, it, expect } from 'vitest';
import { parseLcCheckInput } from './lcCheckInput';
import { TradeDocError } from './tradeDocModel';

describe('lcCheckInput', () => {
  const validRequestId = 'a'.repeat(16);

  it('parses valid preview input (minimal & full)', () => {
    // Minimal
    const min = parseLcCheckInput({ lc_id: 'LC123' }, false);
    expect(min).toEqual({
      lc_id: 'LC123',
      presentation_date: null,
      include_doc_ids: null,
      doc_rev: null,
      expected_lc_rev: null,
      request_id: null,
    });

    // Full
    const full = parseLcCheckInput(
      {
        lc_id: 'LC-001_A',
        presentation_date: '2026-10-15',
        include_doc_ids: ['doc_1', 'doc_2'],
      },
      false
    );
    expect(full.lc_id).toBe('LC-001_A');
    expect(full.presentation_date).toBe('2026-10-15');
    expect(full.include_doc_ids).toEqual(['doc_1', 'doc_2']);
  });

  it('parses valid save input', () => {
    const savePayload = {
      lc_id: 'LC123',
      presentation_date: '2026-10-15',
      include_doc_ids: ['doc_1'],
      doc_rev: 2,
      expected_lc_rev: 1,
      request_id: validRequestId,
    };
    const res = parseLcCheckInput(savePayload, true);
    expect(res.doc_rev).toBe(2);
    expect(res.expected_lc_rev).toBe(1);
    expect(res.request_id).toBe(validRequestId);
  });

  it('rejects save input when any of the three save keys is missing', () => {
    const base = {
      lc_id: 'LC123',
      doc_rev: 1,
      expected_lc_rev: 1,
      request_id: validRequestId,
    };

    // missing doc_rev
    const { doc_rev, ...noDocRev } = base;
    expect(() => parseLcCheckInput(noDocRev, true)).toThrow(TradeDocError);

    // missing expected_lc_rev
    const { expected_lc_rev, ...noLcRev } = base;
    expect(() => parseLcCheckInput(noLcRev, true)).toThrow(TradeDocError);

    // missing request_id
    const { request_id, ...noReqId } = base;
    expect(() => parseLcCheckInput(noReqId, true)).toThrow(TradeDocError);
  });

  it('rejects preview input containing doc_rev, expected_lc_rev, or request_id', () => {
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', doc_rev: 1 }, false)
    ).toThrow(TradeDocError);

    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', expected_lc_rev: 1 }, false)
    ).toThrow(TradeDocError);

    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', request_id: validRequestId }, false)
    ).toThrow(TradeDocError);
  });

  it('validates presentation_date format', () => {
    // 2026-02-30 (invalid day)
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', presentation_date: '2026-02-30' }, false)
    ).toThrow(TradeDocError);

    // slash format
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', presentation_date: '2026/10/09' }, false)
    ).toThrow(TradeDocError);

    // empty string
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', presentation_date: '' }, false)
    ).toThrow(TradeDocError);

    // number
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', presentation_date: 20261010 }, false)
    ).toThrow(TradeDocError);

    // null is OK
    const res = parseLcCheckInput({ lc_id: 'LC123', presentation_date: null }, false);
    expect(res.presentation_date).toBeNull();
  });

  it('validates include_doc_ids bounds, duplicates, and formats', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `doc_${i}`);
    expect(
      parseLcCheckInput({ lc_id: 'LC123', include_doc_ids: ten }, false).include_doc_ids
    ).toHaveLength(10);

    const eleven = Array.from({ length: 11 }, (_, i) => `doc_${i}`);
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', include_doc_ids: eleven }, false)
    ).toThrow(TradeDocError);

    // duplicates
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', include_doc_ids: ['d1', 'd1'] }, false)
    ).toThrow(TradeDocError);

    // traversal
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', include_doc_ids: ['../x'] }, false)
    ).toThrow(TradeDocError);

    // number in array
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', include_doc_ids: [123 as any] }, false)
    ).toThrow(TradeDocError);
  });

  it('validates lc_id constraints', () => {
    expect(() => parseLcCheckInput({ lc_id: '' }, false)).toThrow(TradeDocError);
    expect(() => parseLcCheckInput({ lc_id: '   ' }, false)).toThrow(TradeDocError);
    expect(() => parseLcCheckInput({ lc_id: 'a'.repeat(201) }, false)).toThrow(TradeDocError);
    expect(() => parseLcCheckInput({ lc_id: 'a/b' }, false)).toThrow(TradeDocError);
  });

  it('rejects root array or null body', () => {
    expect(() => parseLcCheckInput([], false)).toThrow(TradeDocError);
    expect(() => parseLcCheckInput(null, false)).toThrow(TradeDocError);
  });

  it('rejects unknown root keys (including branch_uid)', () => {
    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', branch_uid: 'b_1' }, false)
    ).toThrow(TradeDocError);

    expect(() =>
      parseLcCheckInput({ lc_id: 'LC123', extra_prop: 'val' }, false)
    ).toThrow(TradeDocError);
  });

  it('validates request_id length bounds (15 throws, 16 OK, 64 OK, 65 throws)', () => {
    const base = {
      lc_id: 'LC123',
      doc_rev: 1,
      expected_lc_rev: 1,
    };

    expect(() =>
      parseLcCheckInput({ ...base, request_id: 'a'.repeat(15) }, true)
    ).toThrow(TradeDocError);

    expect(
      parseLcCheckInput({ ...base, request_id: 'a'.repeat(16) }, true).request_id
    ).toBe('a'.repeat(16));

    expect(
      parseLcCheckInput({ ...base, request_id: 'a'.repeat(64) }, true).request_id
    ).toBe('a'.repeat(64));

    expect(() =>
      parseLcCheckInput({ ...base, request_id: 'a'.repeat(65) }, true)
    ).toThrow(TradeDocError);
  });
});
