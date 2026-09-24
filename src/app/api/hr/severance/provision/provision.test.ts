import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateSeverancePay } from '@/lib/hr/laborComplianceEngine';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyIdToken: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { verifyIdToken: mocks.verifyIdToken },
  adminDb: mocks.adminDb,
}));

import { GET, POST } from './route';

describe('HR Severance Pay & Provision Unit Logic', () => {
  it('1년 미만 근속자(300일): 퇴직금 대상 제외 (0원)', () => {
    const result = calculateSeverancePay({
      joinDate: '2025-10-01',
      retireDate: '2026-07-28', // 약 300일
      recent3MonthsTotalWages: 9000000, // 월 300만
      recent3MonthsDays: 92,
    });

    expect(result.serviceDays).toBeLessThan(365);
    expect(result.severancePay).toBe(0);
  });

  it('2년 근속자(730일): 1일 평균임금 10만 원 -> 퇴직금 약 6,000,000원', () => {
    const result = calculateSeverancePay({
      joinDate: '2024-08-01',
      retireDate: '2026-08-01', // 730일 (2년)
      recent3MonthsTotalWages: 9200000, // 1일 평균 100,000원
      recent3MonthsDays: 92,
    });

    expect(result.serviceDays).toBe(730);
    expect(result.averageDailyWage).toBe(100000);
    expect(result.severancePay).toBe(6000000); // 100,000 * 30 * (730 / 365)
  });

  it('전사 충당부채 합산 로직 검증', () => {
    const staff1 = calculateSeverancePay({ joinDate: '2023-01-01', retireDate: '2026-01-01', recent3MonthsTotalWages: 9000000 }); // 3년
    const staff2 = calculateSeverancePay({ joinDate: '2025-06-01', retireDate: '2026-01-01', recent3MonthsTotalWages: 9000000 }); // 1년미만 (0원)
    
    const totalProvision = staff1.severancePay + staff2.severancePay;
    expect(totalProvision).toBe(staff1.severancePay);
    expect(staff2.severancePay).toBe(0);
  });
});

describe('HR Severance Provision API Routes (/api/hr/severance/provision)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('severance: 사원 권한 없음 → 403', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'staff-normal' });
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ company_code: 'COMP-A', role: 'member', rank: '사원' }),
        }),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      headers: { Authorization: 'Bearer test-token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('GET: 대표 권한 및 급여 없는 직원 제외("급여 정보 없음") 검증', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'ceo-1' });
    const userDocMock = {
      exists: true,
      data: () => ({ company_code: 'COMP-A', role: 'master', rank: '대표' }),
    };

    const staffDocs = [
      {
        id: 'user-with-salary',
        data: () => ({
          name: '정직원',
          company_code: 'COMP-A',
          join_date: '2024-01-01',
          base_salary: 4000000,
        }),
      },
      {
        id: 'user-no-salary',
        data: () => ({
          name: '신규직원',
          company_code: 'COMP-A',
          join_date: '2024-01-01',
          base_salary: null,
          salary: undefined,
        }),
      },
    ];

    mocks.adminDb.collection.mockImplementation((col: string) => {
      if (col === 'Users') {
        return {
          doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(userDocMock) })),
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ docs: staffDocs, size: 2 }),
          })),
        };
      }
      return {};
    });

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      headers: { Authorization: 'Bearer test-token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.staff_list).toHaveLength(2);
    const noSalaryStaff = body.staff_list.find((s: any) => s.staff_id === 'user-no-salary');
    expect(noSalaryStaff.salary_info).toBe('급여 정보 없음');
    expect(noSalaryStaff.severance_pay).toBe(0);
    expect(noSalaryStaff.is_eligible).toBe(false);
  });

  it('POST: 사원 권한 없음 → 403 및 거부 시 쓰기 0회', async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: 'staff-normal' });
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ company_code: 'COMP-A', role: 'member', rank: '사원' }),
        }),
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ set: setMock })),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({ provision_amount: 1000000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(setMock).toHaveBeenCalledTimes(0);
  });
});
