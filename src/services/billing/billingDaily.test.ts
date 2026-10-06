import { describe, it, expect, vi, beforeEach } from 'vitest';
import { billingDaily } from './billingDaily';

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

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) assertNoDotsOrUndefined(value);
  }
}

describe('billingDaily', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('플래그 꺼짐 시 쓰기 0건, PG 호출 0건, 즉시 종료', async () => {
    mockIsAutoPayReady.mockResolvedValueOnce(false);
    const mockDb: any = { collection: vi.fn() };

    const res = await billingDaily(mockDb);
    expect(res).toEqual({ success: true, processedCount: 0, skipped: 'FEATURE_FLAG_DISABLED' });
    expect(mockDb.collection).not.toHaveBeenCalled();
    expect(mockProcessInflightCleanup).not.toHaveBeenCalled();
    expect(mockProcessDueRenewal).not.toHaveBeenCalled();
    assertNoDotsOrUndefined(res);
  });

  it('플래그 켜짐 시 Companies 단일 쿼리 및 메모리 정렬 순차 처리', async () => {
    mockIsAutoPayReady.mockResolvedValueOnce(true);
    mockProcessInflightCleanup.mockResolvedValue(null);
    mockProcessDueRenewal.mockResolvedValue({ handled: 'NOT_DUE' });

    const docB = { id: 'cB', data: () => ({ billing: { auto_pay: true, next_charge_on: '2026-11-20' } }) };
    const docA = { id: 'cA', data: () => ({ billing: { auto_pay: true, next_charge_on: '2026-11-10' } }) };

    const mockLimit = vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: false, docs: [docB, docA] }) });
    const mockWhere = vi.fn().mockReturnValue({ limit: mockLimit });
    const mockCollection = vi.fn((col) => {
      if (col === 'Companies') {
        return {
          where: mockWhere,
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ data: () => ({}) }),
            collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }) }) }),
          }),
        };
      }
      return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) }) };
    });

    const mockDb: any = { collection: mockCollection };

    const res = await billingDaily(mockDb);
    expect(res.success).toBe(true);
    expect(res.processedCount).toBe(2);

    // 단일 동등 쿼리 확인
    expect(mockWhere).toHaveBeenCalledWith('billing.auto_pay', '==', true);
    expect(mockLimit).toHaveBeenCalledWith(500);

    // 정렬 순서: cA(11-10)가 cB(11-20)보다 먼저 실행
    expect(mockProcessInflightCleanup.mock.calls[0][0]).toBe('cA');
    expect(mockProcessInflightCleanup.mock.calls[1][0]).toBe('cB');
  });

  it('PG 호출 10건 예산 초과 시 새 결제 시작 0건', async () => {
    mockIsAutoPayReady.mockResolvedValueOnce(true);
    mockProcessInflightCleanup.mockResolvedValue(null);
    // Return pgCalled: true for each
    mockProcessDueRenewal.mockResolvedValue({ handled: 'PAID', pgCalled: true });

    const docs = Array.from({ length: 12 }, (_, i) => ({
      id: `c${i}`,
      data: () => ({ billing: { auto_pay: true, next_charge_on: '2026-11-10' } }),
    }));

    const mockCollection = vi.fn((col) => {
      if (col === 'Companies') {
        return {
          where: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: false, docs }) }) }),
          doc: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ data: () => ({ billing: { auto_pay: true, next_charge_on: '2026-11-10' } }) }),
            collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }) }) }),
          }),
        };
      }
      return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) }) };
    });

    const mockDb: any = { collection: mockCollection };

    const res = await billingDaily(mockDb);
    expect(res.success).toBe(true);
    // 10건 초과 시 processDueRenewal 호출 중단 확인 (최대 10회)
    expect(mockProcessDueRenewal).toHaveBeenCalledTimes(10);
    // 하지만 12개 전체 문서는 순회(정리·안내는 계속)
    expect(mockProcessInflightCleanup).toHaveBeenCalledTimes(12);
  });
});
