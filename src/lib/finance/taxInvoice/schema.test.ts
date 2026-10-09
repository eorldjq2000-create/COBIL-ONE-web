import { describe, it, expect } from 'vitest';
import {
  PROVIDER_VALUES,
  PROVIDER_ENV_VALUES,
  ISSUE_STATE_VALUES,
  NTS_STATUS_VALUES,
  ISSUE_TYPE_VALUES,
  REVERSE_STATE_VALUES,
  MODIFY_CODE_VALUES,
  RECONCILE_STATE_VALUES,
  TaxInvoiceItemSchema,
  PartySnapshotSchema,
  readInvoiceFields,
} from './schema';

describe('taxInvoice/schema (D28 스키마 정본)', () => {
  it('enum 상수값들이 §3-1 표와 정확히 일치한다', () => {
    expect(PROVIDER_VALUES).toEqual(['POPBILL', 'MOCK']);
    expect(PROVIDER_ENV_VALUES).toEqual(['mock', 'test', 'live']);
    expect(ISSUE_TYPE_VALUES).toEqual(['NORMAL', 'REVERSE', 'MODIFY']);
    expect(ISSUE_STATE_VALUES).toEqual([
      'PENDING',
      'ISSUED',
      'FAILED',
      'UNKNOWN',
      'UNKNOWN_REVIEW',
    ]);
    expect(NTS_STATUS_VALUES).toEqual([
      'WAITING',
      'SENT',
      'SUCCESS',
      'FAILED',
      'EXTERNAL',
    ]);
    expect(REVERSE_STATE_VALUES).toEqual([
      'REQUESTED',
      'ISSUED',
      'REFUSED',
      'CANCELED',
    ]);
    expect(MODIFY_CODE_VALUES).toEqual([1, 2, 3, 4, 5, 6]);
    expect(RECONCILE_STATE_VALUES).toEqual(['CONFIRM_CONFLICT']);
  });

  it('TaxInvoiceItemSchema 유효성 검증', () => {
    const valid = {
      name: '소프트웨어 자문용역',
      spec: '월간',
      qty: 1,
      unit_price: 1000000,
      supply: 1000000,
      tax: 100000,
    };
    expect(TaxInvoiceItemSchema.parse(valid)).toEqual(valid);

    expect(() =>
      TaxInvoiceItemSchema.parse({
        ...valid,
        qty: 0,
      })
    ).toThrow();
  });

  it('PartySnapshotSchema 유효성 검증', () => {
    const validParty = {
      corp_num: '1234567890',
      corp_name: '(주)코빌원',
      ceo_name: '홍길동',
      addr: '서울시 강남구 테헤란로 123',
    };
    expect(PartySnapshotSchema.parse(validParty)).toMatchObject(validParty);

    expect(() =>
      PartySnapshotSchema.parse({
        ...validParty,
        corp_num: '12345',
      })
    ).toThrow();
  });

  it('readInvoiceFields: 옛 문서 기본값 해석 (새 필드 부재 시 기본값 처리)', () => {
    const oldDoc = {
      id: 'legacy-1',
      status: 'ISSUE_PENDING',
      type: '매출',
      client: '거래처A',
      supply_amount: 100000,
      tax_amount: 10000,
      date: '2026-08-01',
      nts_transmitted: false, // 웹훅 페이로드 전용 필드, 저장 필드 아님
    };

    const parsed = readInvoiceFields(oldDoc);
    expect(parsed.provider).toBeUndefined();
    expect(parsed.nts_status).toBeUndefined();
    expect(parsed.branch_uid).toBeUndefined();
    expect(parsed.status).toBe('ISSUE_PENDING');
    expect(parsed.write_date).toBe('2026-08-01');
    expect((parsed as Record<string, unknown>).nts_transmitted).toBeUndefined();
  });

  it('readInvoiceFields: 새 문서 필드 정상 파싱', () => {
    const newDoc = {
      provider: 'POPBILL',
      provider_env: 'live',
      mgt_key: 'TI-202610-00001',
      mgt_key_type: 'SELL',
      issue_type: 'NORMAL',
      issue_state: 'ISSUED',
      nts_status: 'SUCCESS',
      nts_confirm_no: '20261010-41000000-12345678',
      write_date: '2026-10-10',
      branch_uid: 'BR-01',
    };

    const parsed = readInvoiceFields(newDoc);
    expect(parsed.provider).toBe('POPBILL');
    expect(parsed.provider_env).toBe('live');
    expect(parsed.mgt_key).toBe('TI-202610-00001');
    expect(parsed.issue_state).toBe('ISSUED');
    expect(parsed.nts_status).toBe('SUCCESS');
    expect(parsed.branch_uid).toBe('BR-01');
  });
});
