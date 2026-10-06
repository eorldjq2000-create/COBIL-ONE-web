import { describe, it, expect, vi, beforeEach } from 'vitest';
import { billingDaily } from './billingDaily';
import { formatPriceIncreaseNoticeMessage, formatPreNoticeMessage } from './renewalNotices';

const mockIsAutoPayReady = vi.fn();
vi.mock('@/lib/billing/autoPayFlag', () => ({
  isAutoPayReady: () => mockIsAutoPayReady(),
}));

const mockProcessInflightCleanup = vi.fn();
const mockProcessDueRenewal = vi.fn();
const mockSendOwnerNotification = vi.fn();

vi.mock('./renewalCharge', () => ({
  processInflightCleanup: (...args: any[]) => mockProcessInflightCleanup(...args),
  processDueRenewal: (...args: any[]) => mockProcessDueRenewal(...args),
  sendOwnerNotification: (...args: any[]) => mockSendOwnerNotification(...args),
}));

describe('billingDaily.fix2', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('회사 A 에서 throw 시 회사 B 는 정상 처리되고 failedCount 1 반환', async () => {
    mockIsAutoPayReady.mockResolvedValueOnce(true);
    mockProcessInflightCleanup.mockImplementation(async (cc: string) => {
      if (cc === 'cA') throw new Error('Company A DB crash');
      return null;
    });
    mockProcessDueRenewal.mockResolvedValue({ handled: 'NOT_DUE' });

    const docA = { id: 'cA', data: () => ({ billing: { auto_pay: true, next_charge_on: '2026-11-10' } }) };
    const docB = { id: 'cB', data: () => ({ billing: { auto_pay: true, next_charge_on: '2026-11-20' } }) };

    const mockLimit = vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: false, docs: [docA, docB] }) });
    const mockDb: any = {
      collection: vi.fn((col) => {
        if (col === 'Companies') {
          return {
            where: vi.fn().mockReturnValue({ limit: mockLimit }),
            doc: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({ data: () => ({}) }),
              collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) })),
            }),
          };
        }
        return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) }) };
      }),
    };

    const res = await billingDaily(mockDb);
    expect(res.success).toBe(true);
    expect(res.processedCount).toBe(1);
    expect(res.failedCount).toBe(1);
    expect(mockProcessInflightCleanup).toHaveBeenCalledWith('cB', expect.anything(), expect.anything(), expect.anything(), expect.anything());
  });

  it('가격 인상 고지 문구에 변경 전·후 금액·"자동결제가 종료"·"설정 > 구독" 포함', () => {
    const msg = formatPriceIncreaseNoticeMessage({
      nextChargeOn: '2026-12-01',
      fromAmount: 50000,
      toAmount: 70000,
      cardLabel: '신한1234',
    });

    expect(msg).toContain('50,000원');
    expect(msg).toContain('70,000원');
    expect(msg).toContain('자동결제가 종료');
    expect(msg).toContain('설정 > 구독');
    expect(msg).toContain('등록 카드 신한1234');
  });

  it('사전 안내 문구에 금액 및 "설정 > 구독" 포함', () => {
    const msg = formatPreNoticeMessage({
      nextChargeOn: '2026-11-20',
      plannedAmount: 55000,
      cardLabel: '비씨5678',
    });

    expect(msg).toContain('55,000원');
    expect(msg).toContain('크레딧 차감 전 월 금액');
    expect(msg).toContain('설정 > 구독');
    expect(msg).toContain('등록 카드 비씨5678');
  });
});
