import { describe, it, expect } from 'vitest';
import { parseIssueInput } from './issueInput';

describe('issueInput', () => {
  const validPayload = {
    shipment_id: 'ship-123',
    carrier_code: 'CJ',
    recipient: {
      name: '홍길동',
      phone: '010-1234-5678',
      zip: '06234',
      address: '서울시 강남구 테헤란로 123',
      address_detail: '4층',
    },
    parcel: {
      item_name: '테스트 상품',
      size: 'M',
      weight_kg: 5.5,
      fare_type: 'CREDIT',
      memo: '부재시 문앞',
    },
    boxes: 2,
  };

  it('유효한 입력이면 정상 통과하고 수령인 전화번호를 정규화한다', () => {
    const res = parseIssueInput(validPayload);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.shipment_id).toBe('ship-123');
    expect(res.data.carrier_code).toBe('CJ');
    expect(res.data.recipient.phone).toBe('01012345678');
    expect(res.data.recipient.name).toBe('홍길동');
    expect(res.data.boxes).toBe(2);
    expect(res.data.parcel.size).toBe('M');
  });

  it('모르는 최상위 필드가 있으면 400 INVALID_INPUT을 반환한다', () => {
    const res = parseIssueInput({ ...validPayload, unknown_field: 'bad' });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(400);
    expect(res.code).toBe('INVALID_INPUT');
  });

  it('모르는 parcel 필드가 있으면 400 INVALID_INPUT을 반환한다', () => {
    const res = parseIssueInput({
      ...validPayload,
      parcel: { ...validPayload.parcel, extra_key: 123 },
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(400);
    expect(res.code).toBe('INVALID_INPUT');
  });

  it('모르는 recipient 필드가 있으면 400 INVALID_INPUT을 반환한다', () => {
    const res = parseIssueInput({
      ...validPayload,
      recipient: { ...validPayload.recipient, company: 'ACME' },
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(400);
    expect(res.code).toBe('INVALID_INPUT');
  });

  it('지원하지 않는 carrier_code는 400을 반환한다', () => {
    const res = parseIssueInput({ ...validPayload, carrier_code: 'DHL' });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(400);
    expect(res.code).toBe('INVALID_INPUT');
  });

  it('박스 수가 1~10 범위를 벗어나거나 정수가 아니면 400을 반환한다', () => {
    expect(parseIssueInput({ ...validPayload, boxes: 0 }).ok).toBe(false);
    expect(parseIssueInput({ ...validPayload, boxes: 11 }).ok).toBe(false);
    expect(parseIssueInput({ ...validPayload, boxes: 1.5 }).ok).toBe(false);
  });

  it('품목명이 1~50자가 아니면 400을 반환한다', () => {
    expect(parseIssueInput({ ...validPayload, parcel: { ...validPayload.parcel, item_name: '' } }).ok).toBe(false);
    expect(parseIssueInput({ ...validPayload, parcel: { ...validPayload.parcel, item_name: 'a'.repeat(51) } }).ok).toBe(false);
  });

  it('택배 크기가 S, M, L이 아니면 400을 반환한다', () => {
    expect(parseIssueInput({ ...validPayload, parcel: { ...validPayload.parcel, size: 'XL' } }).ok).toBe(false);
  });

  it('무게가 0 이하이거나 30을 초과하면 400을 반환한다', () => {
    expect(parseIssueInput({ ...validPayload, parcel: { ...validPayload.parcel, weight_kg: 0 } }).ok).toBe(false);
    expect(parseIssueInput({ ...validPayload, parcel: { ...validPayload.parcel, weight_kg: 30.1 } }).ok).toBe(false);
  });

  it('validateRecipient 검증 실패 시 400 INVALID_INPUT과 해당 필드를 반환한다', () => {
    const res = parseIssueInput({
      ...validPayload,
      recipient: { ...validPayload.recipient, zip: '123' }, // 5자리 아님
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.status).toBe(400);
    expect(res.code).toBe('INVALID_INPUT');
    expect(res.field).toContain('zip');
  });
});
