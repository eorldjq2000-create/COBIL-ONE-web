import { describe, it, expect } from 'vitest';
import {
  deriveAccess,
  tabToStatus,
  tabLabel,
  TRADE_TABS,
  buildListRequest,
  buildLcListRequest,
  selectTab,
  selectLc,
  parseListResponse,
  parseLcListResponse,
  filterRowsByKeyword,
  mergePages,
  statusLabel,
  uncertainText,
  lcSummaryText,
  rowDate,
  tradeErrorText,
  isNotOpen,
  parseErrorCode,
} from './tradeDocList.logic';

const t = (k: string) => k;

describe('tradeDocList.logic', () => {
  it('deriveAccess 7-row truth table', () => {
    expect(deriveAccess({ role: 'viewer', canWriteSales: true, canManageWarehouse: true, canViewSales: true })).toEqual({ sw: false, w: false, v: false });
    expect(deriveAccess({ role: 'master', canWriteSales: false, canManageWarehouse: false, canViewSales: false })).toEqual({ sw: true, w: true, v: true });
    expect(deriveAccess({ role: 'admin', canWriteSales: false, canManageWarehouse: false, canViewSales: false })).toEqual({ sw: true, w: true, v: true });
    expect(deriveAccess({ role: 'user', canWriteSales: true, canManageWarehouse: false, canViewSales: false })).toEqual({ sw: true, w: true, v: true });
    expect(deriveAccess({ role: 'user', canWriteSales: false, canManageWarehouse: true, canViewSales: false })).toEqual({ sw: false, w: true, v: false });
    expect(deriveAccess({ role: 'user', canWriteSales: false, canManageWarehouse: false, canViewSales: true })).toEqual({ sw: false, w: false, v: true });
    expect(deriveAccess({ role: 'user', canWriteSales: false, canManageWarehouse: false, canViewSales: false })).toEqual({ sw: false, w: false, v: false });
  });

  it('tabToStatus and tabLabel for all tabs', () => {
    expect(TRADE_TABS.map(tabToStatus)).toEqual([null, 'EXTRACTED', 'CONFIRMED', 'FAILED', 'VOID']);
    expect(TRADE_TABS.map(tb => tabLabel(tb, t))).toEqual(['전체', '확인 필요', '확정됨', '실패', '취소됨']);
  });

  it('buildListRequest respects single-filter rule, encoding, and cursor', () => {
    expect(buildListRequest({ tab: 'REVIEW', lcId: 'LC 01/A', cursor: '10' })).toEqual({
      url: '/api/v2/r/trade-documents?lc_id=LC%2001%2FA&cursor=10',
      init: { method: 'GET' },
    });
    expect(buildListRequest({ tab: 'REVIEW', lcId: null, cursor: null })).toEqual({
      url: '/api/v2/r/trade-documents?status=EXTRACTED',
      init: { method: 'GET' },
    });
    expect(buildListRequest({ tab: 'ALL', lcId: null, cursor: null })).toEqual({
      url: '/api/v2/r/trade-documents',
      init: { method: 'GET' },
    });
    expect(buildLcListRequest()).toEqual({
      url: '/api/v2/r/letter-of-credits',
      init: { method: 'GET' },
    });
  });

  it('selectTab and selectLc pure state transitions', () => {
    expect(selectTab({ tab: 'ALL', lcId: 'lc1' }, 'REVIEW')).toEqual({ tab: 'REVIEW', lcId: null });
    expect(selectLc({ tab: 'REVIEW', lcId: null }, 'lc1')).toEqual({ tab: 'ALL', lcId: 'lc1' });
    expect(selectLc({ tab: 'REVIEW', lcId: 'lc1' }, null)).toEqual({ tab: 'ALL', lcId: null });
  });

  it('parseListResponse validates strictly', () => {
    const validRaw = {
      docs: [
        { id: '1', doc_type: 'BL', key_value: 'BL-1', status: 'EXTRACTED', uncertain_count: 2, created_at: 1000, lc_summary: { lc_id: 'lc_1', counts: { match: 1, candidate: 2, unverifiable: 0 } } },
        { id: '2', doc_type: 'INVOICE', key_value: 'INV-2', status: 'CONFIRMED', uncertain_count: 0, created_at: 2000, lc_summary: null },
        { id: '3', doc_type: 'AUTO', key_value: 'AUTO-3', status: 'FAILED', uncertain_count: 0, created_at: 3000 },
      ],
      next_cursor: 'cursor_abc',
    };
    const res = parseListResponse(validRaw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.docs).toHaveLength(3);
    expect(res.docs[2].lc_summary).toBeNull();
    expect(res.nextCursor).toBe('cursor_abc');

    expect(parseListResponse({ docs: 'not_array' }).ok).toBe(false);
    expect(parseListResponse({ docs: [{ ...validRaw.docs[0], created_at: 'bad' }] }).ok).toBe(false);
    expect(parseListResponse({ docs: [{ ...validRaw.docs[0], doc_type: 'UNKNOWN' }] }).ok).toBe(false);
    expect(parseListResponse({ docs: [{ ...validRaw.docs[0], uncertain_count: undefined }] }).ok).toBe(false);
    expect(parseListResponse({ docs: [validRaw.docs[0]], next_cursor: 123 })).toEqual({
      ok: true,
      docs: [validRaw.docs[0]],
      nextCursor: null,
    });
  });

  it('parseLcListResponse filters archived_at numbers', () => {
    const raw = {
      lcs: [
        { id: 'lc1', lc_number: 'LC-100', archived_at: null },
        { id: 'lc2', lc_number: 'LC-200', archived_at: 1700000000 },
        { id: 'lc3', lc_number: 'LC-300' },
      ],
    };
    expect(parseLcListResponse(raw)).toEqual({
      ok: true,
      lcs: [
        { id: 'lc1', lcNumber: 'LC-100' },
        { id: 'lc3', lcNumber: 'LC-300' },
      ],
    });
    expect(parseLcListResponse({ lcs: null }).ok).toBe(false);
  });

  it('filterRowsByKeyword and mergePages', () => {
    const rows = [
      { id: '1', doc_type: 'BL', key_value: 'BL-100', status: 'EXTRACTED', uncertain_count: 0, created_at: 1, lc_summary: null },
      { id: '2', doc_type: 'INVOICE', key_value: 'INV-200', status: 'CONFIRMED', uncertain_count: 0, created_at: 2, lc_summary: null },
    ];
    expect(filterRowsByKeyword(rows as any, '')).toHaveLength(2);
    expect(filterRowsByKeyword(rows as any, '  ')).toHaveLength(2);
    expect(filterRowsByKeyword(rows as any, 'bl-100')).toHaveLength(1);
    expect(filterRowsByKeyword(rows as any, 'NONE')).toHaveLength(0);

    const merged = mergePages(rows as any, [
      { id: '2', key_value: 'DUP' },
      { id: '3', key_value: 'NEW' },
    ] as any);
    expect(merged.map(r => r.id)).toEqual(['1', '2', '3']);
  });

  it('uncertainText, lcSummaryText and statusLabel', () => {
    const row = { id: '1', doc_type: 'BL', key_value: 'A', status: 'EXTRACTED', uncertain_count: 3, created_at: 1, lc_summary: { lc_id: 'lc%1', counts: { match: 1, candidate: 2, unverifiable: 0 } } };
    expect(uncertainText(row as any, t)).toBe('3칸');
    expect(uncertainText({ ...row, status: 'CONFIRMED' } as any, t)).toBe('—');
    expect(uncertainText({ ...row, uncertain_count: 0 } as any, t)).toBe('—');

    const lcs = [{ id: 'lc%1', lcNumber: 'LC-PERCENT' }];
    expect(lcSummaryText(row as any, lcs, t)).toBe('LC-PERCENT · 불일치 후보 2');
    expect(lcSummaryText({ ...row, lc_summary: { lc_id: 'lc%1', counts: { match: 1, candidate: 0, unverifiable: 0 } } } as any, lcs, t)).toBe('LC-PERCENT');
    expect(lcSummaryText(row as any, [], t)).toBe('신용장 · 불일치 후보 2');
    expect(lcSummaryText({ ...row, lc_summary: null } as any, lcs, t)).toBe('—');

    expect(statusLabel('UPLOADING', t)).toBe('올리는 중');
    expect(statusLabel('UPLOADED', t)).toBe('읽기 대기');
    expect(statusLabel('EXTRACTING', t)).toBe('읽는 중');
    expect(statusLabel('RETRYING', t)).toBe('읽는 중');
    expect(statusLabel('EXTRACTED', t)).toBe('확인 필요');
    expect(statusLabel('CONFIRMED', t)).toBe('확정됨');
    expect(statusLabel('FAILED', t)).toBe('실패');
    expect(statusLabel('VOID', t)).toBe('취소됨');
    expect(statusLabel('DELETING', t)).toBe('상태 확인 필요');
    expect(statusLabel('OTHER', t)).toBe('상태 확인 필요');
  });

  it('tradeErrorText maps table codes cleanly and parseErrorCode works', () => {
    expect(tradeErrorText('INSUFFICIENT_TOKENS', t)).toBe('AI 코인이 부족합니다. 코인을 충전한 뒤 다시 시도하세요');
    expect(tradeErrorText('RATE_LIMITED', t)).toBe('잠시 후 다시 시도하세요');
    expect(tradeErrorText('NOT_OPEN', t)).toBe('무역 서류 인식은 준비 중입니다.');
    expect(tradeErrorText('HASH_MISMATCH', t)).toBe('파일 올리기에 실패했습니다. 같은 파일로 다시 시도하세요');
    expect(tradeErrorText('PDF_ENCRYPTED', t)).toBe('암호가 걸렸거나 안전하지 않은 파일입니다. 요금은 부과되지 않습니다');
    expect(tradeErrorText('EXTRACT_FAILED', t)).toBe('서류를 읽지 못했습니다. 이용 요금은 돌려드렸습니다');
    expect(tradeErrorText('UNKNOWN_CUSTOM', t)).toBe('처리 중 오류가 발생했습니다');
    expect(tradeErrorText(undefined, t)).toBe('처리 중 오류가 발생했습니다');

    expect(isNotOpen('NOT_OPEN')).toBe(true);
    expect(isNotOpen('OTHER')).toBe(false);

    expect(parseErrorCode({ code: 'NOT_OPEN' })).toBe('NOT_OPEN');
    expect(parseErrorCode({ code: 123 })).toBeUndefined();
    expect(parseErrorCode(null)).toBeUndefined();
    expect(parseErrorCode('string')).toBeUndefined();
  });

  it('rowDate validates KST boundary without local timezone leak', () => {
    // 2026-10-09T15:00:00.000Z is 2026-10-10 00:00:00 KST
    const ms1 = Date.parse('2026-10-09T15:00:00.000Z');
    expect(rowDate(ms1)).toBe('2026-10-10');
    // 2026-10-09T14:59:59.999Z is 2026-10-09 23:59:59 KST
    const ms2 = Date.parse('2026-10-09T14:59:59.999Z');
    expect(rowDate(ms2)).toBe('2026-10-09');
  });
});
