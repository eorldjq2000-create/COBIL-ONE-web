import { describe, it, expect } from 'vitest';
import {
  inboxMessageFor,
  statusBadge,
  uploadSummary,
  draftTotals,
  canConfirm,
  filterByRange,
  queryForTab,
  parseFilename,
  INBOX_MESSAGES,
} from './ediInbox.logic';
import koJson from '@/locales/ko.json';

describe('ediInbox.logic', () => {
  it('문구 표 전 코드 및 하위 코드, RAW_PURGED, 모르는 코드를 올바르게 반환한다', () => {
    Object.keys(INBOX_MESSAGES).forEach((code) => {
      expect(inboxMessageFor(code)).toBe(INBOX_MESSAGES[code]);
    });

    expect(inboxMessageFor('PARSE_FAILED', { errors: [{ code: 'TOO_MANY_LINES' }] })).toBe('줄이 200개를 넘습니다');
    expect(inboxMessageFor('PARSE_FAILED', { code: 'PRICE_NOT_INTEGER' })).toBe('단가가 정수가 아닙니다');
    expect(inboxMessageFor('PARSE_FAILED')).toBe('EDI 문서 구문 분석에 실패했습니다');

    expect(inboxMessageFor('PO_RESENT_DIFFERENT', { po_number: 'PO-123' })).toContain('PO-123');
    expect(inboxMessageFor('PO_RESENT_DIFFERENT')).toContain('내용이 바뀌어');

    expect(inboxMessageFor('LINES_UNMAPPED', { count: 3 })).toBe('연결되지 않은 품목이 3개 있습니다');
    expect(inboxMessageFor('LINES_UNMAPPED')).toBe('연결되지 않은 품목이 있습니다');

    expect(inboxMessageFor('RAW_PURGED', { raw_purge_type: 'MANUAL' })).toBe('원문을 삭제했습니다');
    expect(inboxMessageFor('RAW_PURGED', { raw_purge_type: 'EXPIRED' })).toBe('원문 보관 기간이 지나 삭제되었습니다');
    expect(inboxMessageFor('RAW_PURGED', null)).toBe('원문 보관 기간이 지나 삭제되었습니다');

    expect(inboxMessageFor('UNKNOWN_XYZ')).toBe('오류가 발생했습니다 (UNKNOWN_XYZ)');
    expect(inboxMessageFor('')).toBe('오류가 발생했습니다');
  });

  it('상태 배지 표를 올바르게 반환한다', () => {
    expect(statusBadge('PARSED', 2).label).toBe('초안 · 연결 안 됨 2');
    expect(statusBadge('DRAFTED').label).toBe('초안');
    expect(statusBadge('CONFIRMING').label).toBe('확정 중');
    expect(statusBadge('CONFIRMED').label).toBe('확정');
    expect(statusBadge('REJECTED').label).toBe('반려');
    expect(statusBadge('OTHER').label).toBe('OTHER');
  });

  it('uploadSummary를 계산한다', () => {
    const docs = [{ duplicate: false }, { duplicate: true }, { duplicate: false }];
    expect(uploadSummary(docs)).toBe('새 발주 2건 / 이미 받은 것 1건');
    expect(uploadSummary([])).toBe('새 발주 0건 / 이미 받은 것 0건');
  });

  it('draftTotals를 정수로 합산한다', () => {
    const lines = [
      { qty: 10, unit_price: 1500 },
      { qty: 3, unit_price: 200.5 },
    ];
    expect(draftTotals(lines)).toBe(15602);
    expect(draftTotals([])).toBe(0);
  });

  it('canConfirm 조건을 검증한다 (PARSED, DRAFTED+미연결, DRAFTED 전부 연결)', () => {
    expect(canConfirm({ status: 'PARSED' })).toBe(false);
    expect(canConfirm({ status: 'DRAFTED', unmapped_count: 1 })).toBe(false);
    expect(canConfirm({
      status: 'DRAFTED',
      unmapped_count: 0,
      parsed: { lines: [{ line_no: 1, match: 'UNMAPPED', item_id: null, partner_sku: 'A', qty: 1, uom: 'EA', unit_price: 10, sku_code: null }] },
    })).toBe(false);
    expect(canConfirm({
      status: 'DRAFTED',
      unmapped_count: 0,
      parsed: { lines: [{ line_no: 1, match: 'OK', item_id: 'item-1', partner_sku: 'A', qty: 1, uom: 'EA', unit_price: 10, sku_code: 'SKU1' }] },
    })).toBe(true);
  });

  it('filterByRange에서 KST 경계와 367일 초과 오류를 처리한다', () => {
    // 2026-10-10 00:00:00 KST = 2026-10-09 15:00:00Z
    const doc1 = { doc_id: '1', created_at: Date.parse('2026-10-09T15:00:00.000Z') };
    // 2026-10-10 23:59:59 KST = 2026-10-10 14:59:59Z
    const doc2 = { doc_id: '2', created_at: Date.parse('2026-10-10T14:59:59.000Z') };
    // 2026-10-11 00:00:01 KST
    const doc3 = { doc_id: '3', created_at: Date.parse('2026-10-10T15:00:01.000Z') };

    const res = filterByRange([doc1, doc2, doc3], '2026-10-10', '2026-10-10');
    expect(res.map((d) => d.doc_id)).toEqual(['1', '2']);

    const res367 = filterByRange([doc1], '2026-01-01', '2027-01-03');
    expect(res367.error).toBe('RANGE_TOO_LONG');
    expect(res367.length).toBe(0);
  });

  it('queryForTab의 허용 조합만을 생성한다', () => {
    expect(queryForTab('inbound')).toEqual({
      direction: 'IN',
      status: 'PARSED,DRAFTED,CONFIRMING,CONFIRMED',
    });
    expect(queryForTab('rejected')).toEqual({
      direction: 'IN',
      status: 'REJECTED',
    });
    expect(queryForTab('inbound', 'p-123')).toEqual({
      direction: 'IN',
      partner_id: 'p-123',
    });
    expect(queryForTab('rejected', 'p-123')).toEqual({
      direction: 'IN',
      partner_id: 'p-123',
    });
  });

  it('parseFilename은 RFC5987, 표준, 대체값을 지원한다', () => {
    expect(parseFilename('attachment; filename="order_123.edi"')).toBe('order_123.edi');
    expect(parseFilename("attachment; filename*=UTF-8''%EB%B0%9C%EC%A3%BC.edi")).toBe('발주.edi');
    expect(parseFilename(null, 'default.edi')).toBe('default.edi');
    expect(parseFilename(undefined, 'default.edi')).toBe('default.edi');
    expect(parseFilename('', 'fallback.edi')).toBe('fallback.edi');
  });

  it('한국어 상수가 ko.json 로케일에 등록되어 있다', () => {
    expect((koJson as any)['EDI 문서함']).toBeDefined();
    expect((koJson as any)['받은 발주']).toBeDefined();
    expect((koJson as any)['반려됨']).toBeDefined();
    expect((koJson as any)['발주 파일 올리기']).toBeDefined();
  });
});
