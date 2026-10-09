import { describe, it, expect } from 'vitest';
import {
  isLotExpired,
  isLotExpiryValid,
  isFoodLotExpiredOrNoExpiry,
  getKstDateString,
} from './lotExpiry';

describe('lotExpiry (D11 소비기한 판정)', () => {
  it('UTC 14:59:59(KST 당일 23:59:59)와 UTC 15:00:00(KST 익일 00:00:00) 경계를 정확히 구분한다', () => {
    // 2026-10-09 14:59:59 UTC = 2026-10-09 23:59:59 KST
    const beforeMidnightMs = Date.UTC(2026, 9, 9, 14, 59, 59);
    // 2026-10-09 15:00:00 UTC = 2026-10-10 00:00:00 KST
    const afterMidnightMs = Date.UTC(2026, 9, 9, 15, 0, 0);

    expect(getKstDateString(beforeMidnightMs)).toBe('2026-10-09');
    expect(getKstDateString(afterMidnightMs)).toBe('2026-10-10');

    // 기한이 2026-10-09인 LOT
    const expDate = '2026-10-09';

    // 2026-10-09 KST 기준: 당일이므로 유효 (만료 아님)
    expect(isLotExpired(expDate, beforeMidnightMs)).toBe(false);
    expect(isLotExpiryValid(expDate, beforeMidnightMs)).toBe(true);

    // 2026-10-10 KST 기준: 기한 경과 (만료됨)
    expect(isLotExpired(expDate, afterMidnightMs)).toBe(true);
    expect(isLotExpiryValid(expDate, afterMidnightMs)).toBe(false);
  });

  it('기한 당일은 유효하다 (expiration_date === 오늘 KST)', () => {
    const todayKst = '2026-10-09';
    expect(isLotExpired('2026-10-09', todayKst)).toBe(false);
    expect(isLotExpiryValid('2026-10-09', todayKst)).toBe(true);
  });

  it('기한 전날(어제)은 만료된 것으로 판정한다', () => {
    const todayKst = '2026-10-09';
    expect(isLotExpired('2026-10-08', todayKst)).toBe(true);
    expect(isLotExpiryValid('2026-10-08', todayKst)).toBe(false);
  });

  it('사후 배정은 원 출하일(refDate)을 기준으로 판정한다', () => {
    const origShipmentDate = '2026-09-01';
    // 2026-09-02 만료 LOT: 9월 1일 기준으로는 유효
    expect(isLotExpired('2026-09-02', origShipmentDate)).toBe(false);
    // 2026-08-31 만료 LOT: 9월 1일 기준으로는 만료
    expect(isLotExpired('2026-08-31', origShipmentDate)).toBe(true);
  });

  it('식품 품목은 기한이 없는 경우(null/empty) 만료 취급한다', () => {
    const todayKst = '2026-10-09';
    expect(isFoodLotExpiredOrNoExpiry(null, todayKst)).toBe(true);
    expect(isFoodLotExpiredOrNoExpiry('', todayKst)).toBe(true);
    expect(isFoodLotExpiredOrNoExpiry(undefined, todayKst)).toBe(true);
    expect(isFoodLotExpiredOrNoExpiry('2026-10-08', todayKst)).toBe(true);
    expect(isFoodLotExpiredOrNoExpiry('2026-10-10', todayKst)).toBe(false);
  });

  it('비식품은 기한이 없는 경우(null/empty) 만료되지 않은 것으로 본다', () => {
    const todayKst = '2026-10-09';
    expect(isLotExpired(null, todayKst)).toBe(false);
    expect(isLotExpired('', todayKst)).toBe(false);
    expect(isLotExpired(undefined, todayKst)).toBe(false);
  });
});
