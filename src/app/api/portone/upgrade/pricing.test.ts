import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { calculateUpgradeAmount } from './pricing';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

describe('calculateUpgradeAmount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-25T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('SystemConfig/Pricing 문서가 없으면 기본 요금(BASIC: 25000, PRO: 40000, PREMIUM: 80000)을 적용한다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const resBasic = await calculateUpgradeAmount({ planType: 'FREE' }, 'BASIC', 'billingKey123');
    expect(resBasic).toEqual({ finalAmount: 25000, monthlyPrice: 25000 });

    const resPro = await calculateUpgradeAmount({ planType: 'FREE' }, 'PRO', 'billingKey123');
    expect(resPro).toEqual({ finalAmount: 40000, monthlyPrice: 40000 });

    const resPremium = await calculateUpgradeAmount({ planType: 'FREE' }, 'PREMIUM', 'billingKey123');
    expect(resPremium).toEqual({ finalAmount: 80000, monthlyPrice: 80000 });
  });

  it('SystemConfig/Pricing 문서가 존재하면 해당 값이 기본 요금을 덮어쓴다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ monthlyBasic: 30000, monthlyPro: 50000, monthlyPremium: 100000 }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const res = await calculateUpgradeAmount({ planType: 'FREE' }, 'BASIC', 'billingKey123');
    expect(res).toEqual({ finalAmount: 30000, monthlyPrice: 30000 });
  });

  it('salePercentage가 적용되면 할인된 금액을 적용한다 (20% 할인 시 25000 -> 20000)', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ salePercentage: 20 }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const res = await calculateUpgradeAmount({ planType: 'FREE' }, 'BASIC', 'billingKey123');
    expect(res).toEqual({ finalAmount: 20000, monthlyPrice: 20000 });
  });

  it('planType이 FREE이거나 subscription_end_date가 없거나 billingKey가 없으면 일할계산 없이 전액 계산된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const companyData = {
      planType: 'BASIC',
      subscription_end_date: { toDate: () => new Date('2026-09-05T12:00:00Z') },
    };

    // billingKey가 없는 경우 -> 전액
    const resNoKey = await calculateUpgradeAmount(companyData, 'PRO', '');
    expect(resNoKey).toEqual({ finalAmount: 40000, monthlyPrice: 40000 });

    // subscription_end_date가 없는 경우 -> 전액
    const resNoEndDate = await calculateUpgradeAmount({ planType: 'BASIC' }, 'PRO', 'key');
    expect(resNoEndDate).toEqual({ finalAmount: 40000, monthlyPrice: 40000 });

    // FREE 플랜인 경우 -> 전액
    const resFree = await calculateUpgradeAmount({ planType: 'FREE' }, 'PRO', 'key');
    expect(resFree).toEqual({ finalAmount: 40000, monthlyPrice: 40000 });
  });

  it('일할계산 및 10원 단위 절사가 정확히 반영된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    // 현재시각: 2026-08-25T12:00:00Z
    // 만료일: 2026-09-04T12:00:00Z (정확히 10일 남음)
    // currentPlan: BASIC (25,000), targetPlan: PRO (40,000)
    // dailyValue = 25000 / 30 = 833.3333...
    // creditAmount = floor(833.3333... * 10) = floor(8333.333...) = 8333
    // finalAmount = 40000 - 8333 = 31667
    // 10원 단위 절사: floor(31667 / 10) * 10 = 31660
    const companyData = {
      planType: 'BASIC',
      subscription_end_date: { toDate: () => new Date('2026-09-04T12:00:00Z') },
    };

    const res = await calculateUpgradeAmount(companyData, 'PRO', 'billingKey123');
    expect(res.finalAmount).toBe(31660);
    expect(res.monthlyPrice).toBe(40000);
  });

  it('만료일이 이미 지난 경우(diffTime <= 0) creditAmount는 0이 된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const companyData = {
      planType: 'BASIC',
      subscription_end_date: { toDate: () => new Date('2026-08-20T12:00:00Z') }, // 5일 지남
    };

    const res = await calculateUpgradeAmount(companyData, 'PRO', 'billingKey123');
    expect(res).toEqual({ finalAmount: 40000, monthlyPrice: 40000 });
  });

  it('finalAmount가 음수가 되지 않고 0으로 클램프된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    // PRO(40000)에서 BASIC(25000)으로 다운그레이드 시 차액 크레딧이 40000에 가까워 targetPrice(25000)보다 클 경우
    const companyData = {
      planType: 'PRO',
      subscription_end_date: { toDate: () => new Date('2026-09-20T12:00:00Z') }, // 약 26일 남음
    };

    const res = await calculateUpgradeAmount(companyData, 'BASIC', 'billingKey123');
    expect(res.finalAmount).toBe(0);
  });

  it('알 수 없는 플랜명을 넣으면 예외를 던진다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    await expect(calculateUpgradeAmount({ planType: 'FREE' }, 'UNKNOWN_PLAN', 'billingKey123'))
      .rejects.toThrow(/INVALID_PLAN/);
  });

  it('목표 플랜이 "NOPE_PLAN"(목록 밖)이면 throw 하고 메시지에 INVALID_PLAN을 포함한다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ get: getDocMock }) }) });
    await expect(calculateUpgradeAmount({ planType: 'FREE' }, 'NOPE_PLAN', 'billingKey123'))
      .rejects.toThrow(/INVALID_PLAN/);
  });

  it('현재 플랜이 "TRIAL"(목록 밖)이고 billingKey와 남은 기간이 있어도 throw 하지 않고 정가 전액(크레딧 0원) 청구된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ get: getDocMock }) }) });
    const companyData = {
      planType: 'TRIAL',
      subscription_end_date: { toDate: () => new Date('2026-09-04T12:00:00Z') },
    };
    const res = await calculateUpgradeAmount(companyData, 'PRO', 'billingKey123');
    expect(res.finalAmount).toBe(40000);
    expect(res.monthlyPrice).toBe(40000);
  });

  it('현재 플랜이 "PRO"(목록 안)이고 남은 기간이 있으면 크레딧이 차감되어 finalAmount < 목표 정가가 된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ get: getDocMock }) }) });
    const companyData = {
      planType: 'PRO',
      subscription_end_date: { toDate: () => new Date('2026-09-04T12:00:00Z') },
    };
    const res = await calculateUpgradeAmount(companyData, 'PREMIUM', 'billingKey123');
    expect(res.finalAmount).toBeLessThan(80000);
    expect(res.monthlyPrice).toBe(80000);
  });

  it('salePercentage가 설정된 경우 목표가에 할인이 반영된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: true, data: () => ({ salePercentage: 10 }) });
    mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ get: getDocMock }) }) });
    const res = await calculateUpgradeAmount({ planType: 'FREE' }, 'PRO', 'billingKey123');
    expect(res.monthlyPrice).toBe(36000);
    expect(res.finalAmount).toBe(36000);
  });
});

