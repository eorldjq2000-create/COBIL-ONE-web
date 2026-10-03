import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateOEE } from '@/lib/production/oeeEngine';
import { analyzeAbcXyz } from '@/lib/warehouse/abcXyzEngine';
import { forecastCashFlow } from '@/lib/finance/cashFlowForecastEngine';
import {
  checkWeekly52Hours,
  calculateSeverancePay,
  calculateAnnualLeaveAllowance,
} from '@/lib/hr/laborComplianceEngine';
import { POST as handleProxyDelegate } from '@/app/api/approval/proxy-delegate/route';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('All Modules Enterprise Enhancements - Production OEE, Warehouse ABC-XYZ, Finance Cashflow, HR Labor Law, Approval Proxy', () => {
  let mockAdminDb: any;
  let mockDocRef: any;

  beforeEach(() => {
    vi.clearAllMocks();

    (verifyUser as any).mockResolvedValue({
      userData: {
        uid: 'USER-DIRECTOR',
        user_name: '총괄이사',
        company_code: 'COMP-001',
      },
    });

    mockDocRef = { id: 'PROXY-101', set: vi.fn().mockResolvedValue(true) };
    const mockLockDocRef = {
      id: 'USER-DIRECTOR',
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
      set: vi.fn().mockResolvedValue(true),
    };
    const mockUsersDocRef = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ company_code: 'COMP-001', is_approved: true, user_name: '김부장' }),
      }),
    };
    const mockDelegationsQuery = { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: [] }) };

    mockAdminDb = {
      collection: vi.fn().mockImplementation((col: string) => {
        if (col === 'Users') return { doc: vi.fn().mockReturnValue(mockUsersDocRef) };
        if (col === 'Companies') {
          return {
            doc: vi.fn().mockReturnValue({
              collection: vi.fn().mockImplementation((subCol: string) => {
                if (subCol === 'ProxyDelegations') return { doc: vi.fn().mockReturnValue(mockDocRef), where: vi.fn().mockReturnValue(mockDelegationsQuery) };
                if (subCol === 'ProxyDelegationLocks') return { doc: vi.fn().mockReturnValue(mockLockDocRef) };
                return {};
              }),
            }),
          };
        }
        return {};
      }),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
        get: vi.fn(async (target: any) => (target === mockLockDocRef ? mockLockDocRef.get() : { docs: [] })),
        set: vi.fn((ref: any, data: any) => (ref === mockDocRef || ref?.id === 'PROXY-101' ? mockDocRef.set(data) : mockLockDocRef.set(data))),
      })),
    };

    (getAdminDb as any).mockReturnValue(mockAdminDb);
  });

  it('ISO 22400 표준 OEE(설비 종합 효율) 계산이 정확하다', () => {
    const res = calculateOEE({
      plannedOperatingTimeMinutes: 480, // 8시간
      downtimeMinutes: 48,              // 10% 비가동 -> Availability 0.90
      idealCycleTimeSeconds: 10,        // 10초당 1개
      totalPiecesProduced: 2592,        // 25920초 / 25920초 -> Performance 1.00
      goodPiecesProduced: 2462,         // 2462 / 2592 -> Quality 0.95
    });

    expect(res.availability).toBe(0.9);
    expect(res.oeePercent).toBeGreaterThanOrEqual(85);
    expect(res.grade).toBe('WORLD_CLASS');
  });

  it('창고 ABC-XYZ 복합 매트릭스 및 안전재고/ROP 계산이 정확하다', () => {
    const res = analyzeAbcXyz({
      itemCode: 'ITEM-ROBOT-ARM',
      itemName: '고성능 로봇 암',
      unitPrice: 1000000,
      monthlyDemands: [50, 52, 48, 51, 49, 50], // 매우 안정적인 수요 (CV 낮음 -> X),
      leadTimeDays: 14,
    });

    expect(res.abcClass).toBe('A');
    expect(res.xyzClass).toBe('X');
    expect(res.matrixCode).toBe('AX');
    expect(res.safetyStock).toBeGreaterThan(0);
    expect(res.reorderPoint).toBeGreaterThan(res.safetyStock);
  });

  it('30/60/90일 현금흐름(Cash Flow) 유동성 워터폴 예측이 정확하다', () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const res = forecastCashFlow({
      initialCashBalance: 50000000, // 5000만원
      inflows: [{ dueDate: todayStr, amount: 20000000, customerName: '삼성' }],
      outflows: [{ dueDate: todayStr, amount: 10000000, vendorName: 'LG', category: 'PURCHASE' }],
      daysAhead: 90,
    });

    expect(res.initialCash).toBe(50000000);
    expect(res.isShortageRisk).toBe(false);
    expect(res.days30Balance).toBeGreaterThan(0);
  });

  it('근로기준법 주 52시간 가드 및 법정 퇴직금/연차수당 계산이 정확하다', () => {
    // 1. 주 52시간 검증 (40시간 + 15시간 연장 = 55시간 -> 위반)
    const hoursRes = checkWeekly52Hours({
      regularHours: 40,
      overtimeHours: 15,
      nightHours: 0,
      holidayHours: 0,
    });
    expect(hoursRes.isCompliant).toBe(false);
    expect(hoursRes.status).toBe('VIOLATION');
    expect(hoursRes.overtimeExceededHours).toBe(3);

    // 2. 퇴직금 계산 (3년 재직, 최근 3개월 임금 900만원 -> 약 899~900만원 수준)
    const sevRes = calculateSeverancePay({
      joinDate: '2021-01-01',
      retireDate: '2024-01-01',
      recent3MonthsTotalWages: 9000000,
    });
    expect(sevRes.severancePay).toBeGreaterThan(8000000);
    expect(sevRes.serviceYears).toBeCloseTo(3, 1);

    // 3. 미사용 연차수당 계산 (월급 300만원, 미사용 5일)
    const leaveRes = calculateAnnualLeaveAllowance({
      unusedDays: 5,
      monthlyOrdinarySalary: 3000000,
    });
    expect(leaveRes.allowanceAmount).toBeGreaterThan(500000);
  });

  it('전자결재 대리 결재자 위임(Proxy Delegation) 등록 (POST /api/approval/proxy-delegate)', async () => {
    const today = toKstDateString();
    const nextWeek = toKstDateString(new Date(Date.now() + 7 * 86400000));
    const req = new Request('http://localhost/api/approval/proxy-delegate', {
      method: 'POST',
      body: JSON.stringify({
        proxy_uid: 'USER-DEPUTY',
        proxy_name: '김부장',
        start_date: today,
        end_date: nextWeek,
        reason: '해외 학회 출장',
      }),
    });

    const res = await handleProxyDelegate(req as any);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.delegation.proxy_uid).toBe('USER-DEPUTY');
    expect(mockDocRef.set).toHaveBeenCalled();
  });
});
