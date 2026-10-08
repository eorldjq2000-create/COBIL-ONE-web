import { describe, it, expect } from 'vitest';
import { resolveCarrier, getCarrierName } from './carriers';
import {
  normalizeTrackingNo,
  validateWaybillInput,
  mergeWaybills,
  removeWaybill,
  syncPrimary,
  ledgerTrackingView,
  WaybillRecord,
} from './waybill';

describe('carriers', () => {
  it('자유 텍스트 택배사 코드 변환 및 표시명 조회', () => {
    expect(resolveCarrier('CJ대한통운')).toBe('CJ');
    expect(resolveCarrier('한진택배')).toBe('HANJIN');
    expect(resolveCarrier('롯데')).toBe('LOTTE');
    expect(resolveCarrier('우체국택배')).toBe('EPOST');
    expect(resolveCarrier('로젠')).toBe('LOGEN');
    expect(resolveCarrier('DHL')).toBe('DHL');
    expect(resolveCarrier('FedEx')).toBe('FEDEX');
    expect(resolveCarrier('페덱스')).toBe('FEDEX');
    expect(resolveCarrier('알수없는택배')).toBe('ETC');
    expect(resolveCarrier(null)).toBe('ETC');
    expect(getCarrierName('CJ')).toBe('CJ대한통운');
    expect(getCarrierName('ETC')).toBe('기타');
  });
});

describe('normalizeTrackingNo', () => {
  it('하이픈과 공백 제거 정규화 (123-456 7890)', () => {
    expect(normalizeTrackingNo('123-456 7890')).toBe('1234567890');
  });

  it('앞뒤 공백 제거', () => {
    expect(normalizeTrackingNo('  12345678  ')).toBe('12345678');
  });

  it('길이 제한 8자 미만(7자) 및 20자 초과(21자) 거부', () => {
    expect(normalizeTrackingNo('1234567')).toBeNull();
    expect(normalizeTrackingNo('123456789012345678901')).toBeNull();
    expect(normalizeTrackingNo('12345678')).toBe('12345678');
    expect(normalizeTrackingNo('12345678901234567890')).toBe('12345678901234567890');
  });

  it('한글 및 이모지 포함 번호 거부', () => {
    expect(normalizeTrackingNo('12345678한글')).toBeNull();
    expect(normalizeTrackingNo('12345678📦')).toBeNull();
  });

  it('대소문자 혼합 영숫자 대문자 정규화', () => {
    expect(normalizeTrackingNo('ab12-34cd-56')).toBe('AB1234CD56');
  });
});

describe('validateWaybillInput', () => {
  it('정상 입력 및 boxes 미입력 기본값(1)', () => {
    const res = validateWaybillInput({ carrier: 'CJ', number: '12345678' });
    expect(res.valid).toBe(true);
    expect(res.boxes).toBe(1);
    expect(res.carrier_code).toBe('CJ');
    expect(res.tracking_number).toBe('12345678');
  });

  it('boxes 이상값(0, -1, 1.5, "2", NaN, 100) 거부', () => {
    const badBoxes = [0, -1, 1.5, '2', NaN, 100];
    for (const b of badBoxes) {
      const res = validateWaybillInput({ carrier: 'CJ', number: '12345678', boxes: b });
      expect(res.valid).toBe(false);
    }
    const goodRes = validateWaybillInput({ carrier: 'CJ', number: '12345678', boxes: 99 });
    expect(goodRes.valid).toBe(true);
    expect(goodRes.boxes).toBe(99);
  });
});

describe('mergeWaybills & removeWaybill', () => {
  it('대소문자 혼합 중복(ab12… vs AB12… 동일 취급) 멱등성 유지', () => {
    const w1: WaybillRecord = { carrier_code: 'CJ', tracking_number: 'ab12345678', boxes: 1 };
    const w2: WaybillRecord = { carrier_code: 'CJ', tracking_number: 'AB12345678', boxes: 2 };
    const merged = mergeWaybills([w1], w2);
    expect(merged).toHaveLength(1);
    expect(merged[0].tracking_number).toBe('ab12345678');
  });

  it('최대 20개 허용 및 21번째 운송장 추가 거부', () => {
    const list: WaybillRecord[] = [];
    for (let i = 1; i <= 20; i++) {
      list.push({ carrier_code: 'CJ', tracking_number: `NUM${10000000 + i}`, boxes: 1 });
    }
    expect(list).toHaveLength(20);
    const extra: WaybillRecord = { carrier_code: 'CJ', tracking_number: 'NUM99999999', boxes: 1 };
    expect(() => mergeWaybills(list, extra)).toThrow('최대 20개');
  });

  it('운송장 삭제 및 존재하지 않는 번호 삭제(변화 없음)', () => {
    const list: WaybillRecord[] = [
      { carrier_code: 'CJ', tracking_number: '12345678', boxes: 1 },
      { carrier_code: 'HANJIN', tracking_number: '87654321', boxes: 1 },
    ];
    const unchanged = removeWaybill(list, '99999999');
    expect(unchanged).toHaveLength(2);

    const removed = removeWaybill(list, '1234-5678');
    expect(removed).toHaveLength(1);
    expect(removed[0].tracking_number).toBe('87654321');
  });
});

describe('syncPrimary & ledgerTrackingView', () => {
  it('빈 배열 syncPrimary(→ 기존 필드 비움 표시)', () => {
    const emptySync = syncPrimary([]);
    expect(emptySync.tracking_number).toBe('');
    expect(emptySync.carrier_name).toBe('');
    expect(emptySync.carrier_code).toBe('');
    expect(emptySync.tracking_numbers).toEqual([]);
    expect(emptySync.tracking_status).toBe('NONE');
  });

  it('단일 및 다중 운송장 첫 번째 기준 syncPrimary', () => {
    const waybills: WaybillRecord[] = [
      { carrier_code: 'CJ', tracking_number: '12345678', boxes: 1, status: 'IN_TRANSIT' },
      { carrier_code: 'HANJIN', tracking_number: '87654321', boxes: 1, status: 'REGISTERED' },
    ];
    const res = syncPrimary(waybills);
    expect(res.tracking_number).toBe('12345678');
    expect(res.carrier_code).toBe('CJ');
    expect(res.carrier_name).toBe('CJ대한통운');
    expect(res.tracking_numbers).toEqual(['12345678', '87654321']);
    expect(res.tracking_status).toBe('IN_TRANSIT');
  });

  it('구형 문서(invoice_no 만 있음, waybills 없음) 장부 표시', () => {
    const legacy = { invoice_no: '12345678', carrier_name: '한진택배' };
    const view = ledgerTrackingView(legacy);
    expect(view.label).toBe('접수/등록');
    expect(view.tone).toBe('info');
    expect(view.hint).toContain('12345678');
    expect(view.suggestDeliver).toBe(false);
  });

  it('DELIVERED 알림 시 suggestDeliver:true 및 출하완료 시 완료 표시', () => {
    const inDelivery = {
      tracking_number: '12345678',
      tracking_status: 'DELIVERED',
      status: 'SHIPPED',
    };
    const v1 = ledgerTrackingView(inDelivery);
    expect(v1.suggestDeliver).toBe(true);
    expect(v1.tone).toBe('success');

    const confirmed = {
      tracking_number: '12345678',
      tracking_status: 'DELIVERED',
      status: 'DELIVERED',
    };
    const v2 = ledgerTrackingView(confirmed);
    expect(v2.suggestDeliver).toBe(false);
    expect(v2.label).toBe('배송완료');
  });
});
