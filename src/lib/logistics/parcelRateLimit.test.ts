import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  checkParcelLimit,
  checkParcelRequestLimit,
  markVendorBackoff,
  isVendorBackedOff,
  clearVendorBackoffs,
  PARCEL_LIMITS,
} from './parcelRateLimit';
import { checkRateLimit } from '@/lib/rateLimit';

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn(),
}));

describe('parcelRateLimit - D23 상수 및 속도 제한 / 백오프 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearVendorBackoffs();
  });

  it('D23 상수 표 값 일치 검증', () => {
    expect(PARCEL_LIMITS.parcel_issue.user).toEqual({ limit: 20, windowSeconds: 600 });
    expect(PARCEL_LIMITS.parcel_issue.company).toEqual({ limit: 200, windowSeconds: 3600 });
    expect(PARCEL_LIMITS.contract_save.user).toEqual({ limit: 20, windowSeconds: 3600 });
    expect(PARCEL_LIMITS.contract_verify.user).toEqual({ limit: 6, windowSeconds: 600 });
    expect(PARCEL_LIMITS.issue_resolve.user).toEqual({ limit: 30, windowSeconds: 600 });
    expect(PARCEL_LIMITS.tracking_refresh.user).toEqual({ limit: 30, windowSeconds: 600 });
    expect(PARCEL_LIMITS.tracking_refresh.company).toEqual({ limit: 300, windowSeconds: 3600 });
    expect(PARCEL_LIMITS.vendor_call.company).toEqual({ limit: 1000, windowSeconds: 86400 });
  });

  it('필수 조건 2: 10박스 발행 시 회사 공용 키 10회 소비 및 1,001번째 RATE_LIMITED', async () => {
    const mockCheck = vi.mocked(checkRateLimit);
    let count = 0;
    mockCheck.mockImplementation(async () => {
      count += 1;
      if (count <= 1000) {
        return { success: true, limit: 1000, remaining: 1000 - count, reset: 1700086400000 };
      }
      return { success: false, limit: 1000, remaining: 0, reset: 1700086400000 };
    });

    const cc = 'COMP_BOX';
    const nowMs = 1700000000000;

    // 10박스 발행 시 직전에 10회 소비
    for (let i = 0; i < 10; i++) {
      const res = await checkParcelLimit({ cc }, nowMs);
      expect(res).toEqual({ ok: true });
    }
    expect(mockCheck).toHaveBeenCalledTimes(10);
    expect(mockCheck).toHaveBeenLastCalledWith('parcel:vendor:COMP_BOX', 1000, 86400);

    // 1,000번째까지 채운 후 1,001번째 호출 시뮬레이션
    count = 1000;
    const overRes = await checkParcelLimit({ cc }, nowMs);
    expect(overRes.ok).toBe(false);
    expect(overRes).toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSec: 86400,
    });
  });

  it('§11-20 발행 21번째 429(RATE_LIMITED) 및 다른 회사/사용자 격리', async () => {
    const mockCheck = vi.mocked(checkRateLimit);
    const store = new Map<string, number>();

    mockCheck.mockImplementation(async (key: string, limit: number) => {
      const cur = (store.get(key) || 0) + 1;
      store.set(key, cur);
      if (cur <= limit) {
        return { success: true, limit, remaining: limit - cur, reset: 1700000600000 };
      }
      return { success: false, limit, remaining: 0, reset: 1700000600000 };
    });

    const nowMs = 1700000000000;
    const target = { cc: 'C1', uid: 'U1' };

    // 20번째까지 성공
    for (let i = 0; i < 20; i++) {
      const r = await checkParcelRequestLimit('parcel_issue', target, nowMs);
      expect(r.ok).toBe(true);
    }

    // 21번째 실패
    const r21 = await checkParcelRequestLimit('parcel_issue', target, nowMs);
    expect(r21).toEqual({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSec: 600,
    });

    // 다른 사용자(U2), 다른 회사(C2)는 영향 없음
    const otherUser = await checkParcelRequestLimit('parcel_issue', { cc: 'C1', uid: 'U2' }, nowMs);
    expect(otherUser.ok).toBe(true);

    const otherCompany = await checkParcelRequestLimit('parcel_issue', { cc: 'C2', uid: 'U1' }, nowMs);
    expect(otherCompany.ok).toBe(true);
  });

  it('§11-20 승인 확인 7번째, 지금 조회 31번째 제한', async () => {
    const mockCheck = vi.mocked(checkRateLimit);
    const store = new Map<string, number>();

    mockCheck.mockImplementation(async (key: string, limit: number) => {
      const cur = (store.get(key) || 0) + 1;
      store.set(key, cur);
      return cur <= limit
        ? { success: true, limit, remaining: limit - cur, reset: 1700000600000 }
        : { success: false, limit, remaining: 0, reset: 1700000600000 };
    });

    const nowMs = 1700000000000;

    // contract_verify: limit 6 -> 7번째 실패
    for (let i = 0; i < 6; i++) {
      const r = await checkParcelRequestLimit('contract_verify', { cc: 'C1', uid: 'U1' }, nowMs);
      expect(r.ok).toBe(true);
    }
    const r7 = await checkParcelRequestLimit('contract_verify', { cc: 'C1', uid: 'U1' }, nowMs);
    expect(r7.ok).toBe(false);

    // tracking_refresh: limit 30 -> 31번째 실패
    for (let i = 0; i < 30; i++) {
      const r = await checkParcelRequestLimit('tracking_refresh', { cc: 'C1', uid: 'U1' }, nowMs);
      expect(r.ok).toBe(true);
    }
    const r31 = await checkParcelRequestLimit('tracking_refresh', { cc: 'C1', uid: 'U1' }, nowMs);
    expect(r31.ok).toBe(false);
  });

  it('백오프 5분 경계 ±1초 검증', () => {
    const startMs = 1000;
    markVendorBackoff('epost', startMs);

    // 만료 시점 = startMs + 300,000 = 301,000
    // 1초 전 (300,000)
    expect(isVendorBackedOff('epost', 300000)).toBe(true);
    // 1ms 전 (300,999)
    expect(isVendorBackedOff('epost', 300999)).toBe(true);
    // 경계 시점 (301,000) -> 백오프 해제
    expect(isVendorBackedOff('epost', 301000)).toBe(false);
    // 1초 후 (302,000) -> 해제 유지
    expect(isVendorBackedOff('epost', 302000)).toBe(false);
  });

  it('속도 제한 키 이름에 이메일·비밀 정보 없음 검증', async () => {
    const mockCheck = vi.mocked(checkRateLimit);
    mockCheck.mockResolvedValue({ success: true, limit: 10, remaining: 9, reset: 1700000000000 });

    await checkParcelRequestLimit('parcel_issue', { cc: 'COMP_1', uid: 'user_123' });
    await checkParcelLimit({ cc: 'COMP_1' });

    for (const call of mockCheck.mock.calls) {
      const key = call[0];
      expect(key).not.toMatch(/@/);
      expect(key).not.toMatch(/secret|token|password/i);
    }
  });
});
