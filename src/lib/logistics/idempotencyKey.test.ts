import { describe, it, expect } from 'vitest';
import {
  parseIdempotencyKey,
  opKey,
  vendorOrderNo,
  issueId,
  idempotencyLogId,
  type ParcelOperation,
} from './idempotencyKey';

describe('idempotencyKey - §11-16 전 항목 검증', () => {
  it('parseIdempotencyKey: 유효하지 않은 입력은 INVALID_IDEMPOTENCY_KEY 거부', () => {
    const invalidInputs = [
      '',
      '   ',
      'abcdef 1234567890', // 내부 공백
      'a/b',
      '..',
      '한글키테스트1234567',
      'key🚀1234567890123',
      '123456789012345', // 15자
      'a'.repeat(65), // 65자
      'a'.repeat(10000), // 10,000자
      null,
      undefined,
      1234567890123456 as any,
    ];

    for (const input of invalidInputs) {
      const res = parseIdempotencyKey(input);
      expect(res).toEqual({ ok: false, code: 'INVALID_IDEMPOTENCY_KEY' });
    }
  });

  it('parseIdempotencyKey: 앞뒤 공백 trim 및 16~64자 정상 통과', () => {
    const trimmedRes = parseIdempotencyKey('  abcdef1234567890  ');
    expect(trimmedRes).toEqual({ ok: true, key: 'abcdef1234567890' });

    const min16 = parseIdempotencyKey('1234567890123456');
    expect(min16).toEqual({ ok: true, key: '1234567890123456' });

    const max64 = parseIdempotencyKey('a'.repeat(64));
    expect(max64).toEqual({ ok: true, key: 'a'.repeat(64) });

    const withUnderscoreDash = parseIdempotencyKey('key_1234-abcd_5678');
    expect(withUnderscoreDash).toEqual({ ok: true, key: 'key_1234-abcd_5678' });
  });

  it('opKey: 같은 키라도 회사(cc)가 다르면 서로 다른 opKey 생성', () => {
    const key = 'shared-idemp-key-1234';
    const op: ParcelOperation = 'parcel_issue';
    const keyA = opKey('COMP_A', op, key);
    const keyB = opKey('COMP_B', op, key);
    expect(keyA).not.toBe(keyB);
    expect(keyA.length).toBe(32);
    expect(keyB.length).toBe(32);
  });

  it('opKey: 같은 키라도 operation이 다르면 서로 다른 opKey 생성', () => {
    const cc = 'COMP_A';
    const key = 'shared-idemp-key-1234';
    const saveKey = opKey(cc, 'contract_save', key);
    const issueKey = opKey(cc, 'parcel_issue', key);
    const cancelKey = opKey(cc, 'parcel_cancel', key);

    expect(saveKey).not.toBe(issueKey);
    expect(issueKey).not.toBe(cancelKey);
    expect(saveKey).not.toBe(cancelKey);
  });

  it('idempotencyLogId: 헤더 원문이 들어가지 않고 {operation}_{opKey} 형태 유지', () => {
    const rawKey = 'my_raw_header_key_12345678';
    const op: ParcelOperation = 'parcel_issue';
    const hashedOpKey = opKey('COMP_A', op, rawKey);
    const logId = idempotencyLogId(op, hashedOpKey);

    expect(logId).toBe(`parcel_issue_${hashedOpKey}`);
    expect(logId).not.toContain(rawKey);
  });

  it('vendorOrderNo: 27자 영숫자 생성 및 boxSeq 경계값(0, 100) 예외 검증', () => {
    const sampleOpKey = '0123456789abcdef0123456789abcdef';
    const orderNo1 = vendorOrderNo(sampleOpKey, 1);
    expect(orderNo1).toBe(`C${sampleOpKey.slice(0, 24)}01`);
    expect(orderNo1.length).toBe(27);
    expect(/^[A-Za-z0-9]+$/.test(orderNo1)).toBe(true);

    const orderNo99 = vendorOrderNo(sampleOpKey, 99);
    expect(orderNo99).toBe(`C${sampleOpKey.slice(0, 24)}99`);
    expect(orderNo99.length).toBe(27);

    expect(() => vendorOrderNo(sampleOpKey, 0)).toThrow('INVALID_BOX_SEQ');
    expect(() => vendorOrderNo(sampleOpKey, 100)).toThrow('INVALID_BOX_SEQ');
    expect(() => vendorOrderNo(sampleOpKey, -1)).toThrow('INVALID_BOX_SEQ');
    expect(() => vendorOrderNo(sampleOpKey, 1.5)).toThrow('INVALID_BOX_SEQ');
  });

  it('issueId: {opKey}_{boxSeq} 형식 생성', () => {
    const sampleOpKey = 'sampleopkey123456789012345678901';
    expect(issueId(sampleOpKey, 1)).toBe(`${sampleOpKey}_1`);
    expect(issueId(sampleOpKey, 5)).toBe(`${sampleOpKey}_5`);
  });
});
