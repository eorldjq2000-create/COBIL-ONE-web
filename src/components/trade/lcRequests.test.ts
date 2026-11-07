import { describe, it, expect } from 'vitest';
import {
  buildLcRowsRequest, buildLcCreateRequest, buildLcUpdateRequest, buildLcDeleteRequest,
  parseLcRows, parseLcSaved, parseLcDeleted, parseLcError, lcErrorText, deletedText, amountText, filterLcRows,
} from './lcRequests';
import { toLcView } from '@/lib/trade/lcView';
import type { LcBody } from './lcForm.logic';

const t = (k: string) => k;
const stored = {
  lc_number: 'M12AB', issuing_bank: 'Bank', applicant: 'ACME', beneficiary: 'Cobil', client_id: null,
  port_of_loading: { name: 'BUSAN', locode: 'KRPUS' }, port_of_discharge: { name: 'LA', locode: null },
  latest_shipment_date: '2026-12-10', expiry_date: '2026-12-31', presentation_days: 21, max_weight_kg: 900,
  amount: '1234567.5', currency: 'USD', tolerance_pct: 5, partial_shipment: 'PROHIBITED', bank_holidays: ['2026-12-25'],
  memo: 'm', rev: 2, archived_at: null, created_at: 1, created_by: 'u', updated_at: 1, updated_by: 'u', branch_uid: 'b1',
};

describe('lcRequests', () => {
  it('builds list/create/update/delete requests with encoded ids and idempotency key', () => {
    expect(buildLcRowsRequest()).toEqual({ url: '/api/v2/r/letter-of-credits', init: { method: 'GET' } });
    const body = {
      lc_number: 'A1',
      applicant: '11111111-1111-4111-8111-111111111111',
      currency: 'USD',
      amount: '2500',
    } as unknown as LcBody;
    const c = buildLcCreateRequest(body, 'key-1234567890abcdef');
    expect(c.init.method).toBe('POST');
    expect((c.init.headers as Record<string, string>)['Idempotency-Key']).toBe('key-1234567890abcdef');
    expect(JSON.parse(String(c.init.body))).toEqual({
      lc_no: 'A1',
      party_id: '11111111-1111-4111-8111-111111111111',
      currency_code: 'USD',
      amount: '2500',
      expires_on: null,
    });
    const id = 'A%2FB 1';
    expect(buildLcUpdateRequest(id, { rev: 1, memo: 'x' }).url).toBe(`/api/v2/r/letter-of-credits/${encodeURIComponent(id)}`);
    expect(buildLcUpdateRequest(id, { rev: 1 }).init.method).toBe('PATCH');
    expect(buildLcDeleteRequest(id).init.method).toBe('DELETE');
  });

  it('parses the server view (toLcView) and drops archived or malformed rows', () => {
    const view = toLcView('lc1', stored);
    const res = parseLcRows({ lcs: [view, toLcView('lc2', { ...stored, archived_at: 5 }), { id: 3 }] });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({ id: 'lc1', rev: 2, port_of_discharge: { name: 'LA', locode: null }, partial_shipment: 'PROHIBITED' });
    expect(res.rows[0]).not.toHaveProperty('branch_uid');
    expect(parseLcRows({ docs: [] }).ok).toBe(false);
    expect(parseLcSaved({ lc: view })?.lc_number).toBe('M12AB');
    expect(parseLcSaved(null)).toBeNull();
  });

  it('parses delete results and error bodies', () => {
    expect(parseLcDeleted({ id: 'x', archived: true })).toBe('archived');
    expect(parseLcDeleted({ id: 'x', deleted: true })).toBe('deleted');
    expect(parseLcDeleted({ id: 'x' })).toBeNull();
    expect(parseLcError({ code: 'INVALID_LC', field: 'amount', error: 'x' })).toEqual({ code: 'INVALID_LC', field: 'amount' });
    expect(parseLcError('oops')).toEqual({});
  });

  it('maps error codes to user text without leaking server messages', () => {
    expect(lcErrorText({ code: 'INVALID_LC', field: 'amount' }, t)).toBe('금액: 입력값을 확인하세요');
    expect(lcErrorText({ code: 'LC_EXISTS' }, t)).toBe('같은 번호의 신용장이 이미 있습니다');
    expect(lcErrorText({ code: 'REV_CONFLICT' }, t)).toContain('목록을 새로 불러온 뒤');
    expect(lcErrorText({ code: 'NOT_OPEN' }, t)).toBe('무역 서류 인식은 준비 중입니다.');
    expect(lcErrorText({ code: 'FORBIDDEN' }, t)).toBe('이 작업을 할 권한이 없습니다');
    expect(lcErrorText({}, t)).toBe('처리 중 오류가 발생했습니다');
    expect(deletedText('archived', t)).toContain('보관');
  });

  it('formats amounts with grouping and never uses the won sign', () => {
    expect(amountText({ amount: '1234567.5', currency: 'USD' })).toBe('1,234,567.5 USD');
    expect(amountText({ amount: '900', currency: 'KRW' })).toBe('900 KRW');
    expect(amountText({ amount: '900', currency: 'KRW' })).not.toContain('₩');
  });

  it('filters by number, parties and bank', () => {
    const view = parseLcRows({ lcs: [toLcView('lc1', stored), toLcView('lc2', { ...stored, lc_number: 'Z9', applicant: 'Other' })] });
    if (!view.ok) throw new Error('parse');
    expect(filterLcRows(view.rows, ' m12 ').map(r => r.id)).toEqual(['lc1']);
    expect(filterLcRows(view.rows, 'other').map(r => r.id)).toEqual(['lc2']);
    expect(filterLcRows(view.rows, '')).toHaveLength(2);
  });
});
