import { describe, it, expect } from 'vitest';
import { STOP_INPUT_FIELDS, planSheetSave } from './dispatchPlan.logic';

describe('dispatchPlan.allowlist', () => {
  it('STOP_INPUT_FIELDS 상수가 정확한 8개 키를 정의한다', () => {
    expect(STOP_INPUT_FIELDS).toEqual([
      'shipment_id', 'address', 'address_detail', 'receiver_phone',
      'lat', 'lng', 'weight_kg', 'weight_unknown_count',
    ]);
  });

  it('입력 정차에 기사 필드 및 client_id를 섞어도 새 정차에 값이 없거나 prevMatch(또는 addedShipmentFields) 값이 유지된다', () => {
    const inputStops = [
      {
        shipment_id: 'S-NEW',
        address: '서울시 강남구',
        receiver_phone: '010-1111-2222',
        first_done_at: 123,
        proof_id: 'x',
        driver_revert_used: true,
        status: 'DONE',
        client_id: 'OTHER',
      },
    ];

    const addedFields = {
      'S-NEW': {
        client_id: 'REAL-CLIENT',
        client_name: '진짜거래처',
        shipment_no: 'SH-001',
        items_summary: '품목A 외 1건',
      },
    };

    const res = planSheetSave({ status: 'DRAFT' }, [], inputStops, addedFields);
    const stop = res.stops[0];

    expect(stop.shipment_id).toBe('S-NEW');
    expect(stop.address).toBe('서울시 강남구');
    expect(stop.receiver_phone).toBe('010-1111-2222');
    expect(stop.status).toBe('PENDING');
    expect(stop.client_id).toBe('REAL-CLIENT');
    expect(stop.client_name).toBe('진짜거래처');
    expect(stop.shipment_no).toBe('SH-001');
    expect(stop.items_summary).toBe('품목A 외 1건');
    expect(stop.first_done_at).toBeUndefined();
    expect(stop.proof_id).toBeUndefined();
    expect(stop.driver_revert_used).toBeUndefined();
    expect('first_done_at' in stop).toBe(false);
    expect('proof_id' in stop).toBe(false);
    expect('driver_revert_used' in stop).toBe(false);
  });

  it('prevMatch에 first_done_at이 있으면 입력이 null을 보내도 유지된다', () => {
    const prevStops = [
      {
        seq: 1,
        shipment_id: 'S-EXIST',
        status: 'DONE',
        first_done_at: 1728500000000,
        proof_id: 'PROOF-99',
        driver_revert_used: false,
        client_id: 'C-PREV',
        address: '구 주소',
      },
    ];

    const nextStops = [
      {
        shipment_id: 'S-EXIST',
        first_done_at: null,
        proof_id: null,
        driver_revert_used: true,
        status: 'PENDING',
        address: '신 주소',
        receiver_phone: '010-9999-8888',
      },
    ];

    const res = planSheetSave({ status: 'DRAFT' }, prevStops, nextStops);
    const stop = res.stops[0];

    expect(stop.first_done_at).toBe(1728500000000);
    expect(stop.proof_id).toBe('PROOF-99');
    expect(stop.driver_revert_used).toBe(false);
    expect(stop.status).toBe('DONE');
    expect(stop.client_id).toBe('C-PREV');
    expect(stop.address).toBe('신 주소');
    expect(stop.receiver_phone).toBe('010-9999-8888');
  });

  it('새 정차의 client_name은 addedShipmentFields 값으로 채워진다', () => {
    const nextStops = [{ shipment_id: 'S-2' }];
    const addedFields = {
      'S-2': {
        client_id: 'C-2',
        client_name: '에이스물류',
        shipment_no: 'SH-2026-002',
        items_summary: null,
      },
    };

    const res = planSheetSave({ status: 'DRAFT' }, [], nextStops, addedFields);
    expect(res.stops[0].client_name).toBe('에이스물류');
    expect(res.stops[0].client_id).toBe('C-2');
    expect(res.stops[0].shipment_no).toBe('SH-2026-002');
    expect(res.stops[0].items_summary).toBeNull();
  });

  it('변형 입력 3개(대소문자 First_done_at, 중첩 meta, __proto__) 모두 무시되고 프로토타입 오염이 없다', () => {
    const pollutedPayload = JSON.parse(
      '{"shipment_id":"S-POLLUTE","First_done_at":999,"meta":{"proof_id":"X"},"__proto__":{"polluted":true}}'
    );

    const res = planSheetSave({ status: 'DRAFT' }, [], [pollutedPayload]);
    const stop = res.stops[0];

    expect((stop as any).First_done_at).toBeUndefined();
    expect((stop as any).meta).toBeUndefined();
    expect((stop as any).polluted).toBeUndefined();
    expect(({} as any).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  });
});
