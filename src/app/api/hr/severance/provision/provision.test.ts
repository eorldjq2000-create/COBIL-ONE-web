import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateSeverancePay } from '@/lib/hr/laborComplianceEngine';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const createTx = () => {
    let written = false;
    return {
      get: vi.fn(async (ref: any) => {
        if (written) throw new Error('Firestore transactions require all reads to be executed before writes.');
        return ref.get();
      }),
      set: vi.fn((ref: any, data: any) => {
        written = true;
        return ref.set ? ref.set(data) : undefined;
      }),
    };
  };
  return {
    verifyTokenWithMfa: vi.fn(),
    checkCompanyModules: vi.fn(),
    adminDb: {
      collection: vi.fn(),
      runTransaction: vi.fn(async (cb: any) => cb(createTx())),
    },
    createTx,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));

import { GET, POST } from './route';

describe('HR Severance Pay & Provision Unit Logic', () => {
  it('1년 미만 근속자(300일): 퇴직금 대상 제외 (0원)', () => {
    const res = calculateSeverancePay({ joinDate: '2025-10-01', retireDate: '2026-07-28', recent3MonthsTotalWages: 9000000, recent3MonthsDays: 92 });
    expect(res.serviceDays).toBeLessThan(365);
    expect(res.severancePay).toBe(0);
  });

  it('2년 근속자(730일): 1일 평균임금 10만 원 -> 퇴직금 약 6,000,000원', () => {
    const res = calculateSeverancePay({ joinDate: '2024-08-01', retireDate: '2026-08-01', recent3MonthsTotalWages: 9200000, recent3MonthsDays: 92 });
    expect(res.serviceDays).toBe(730);
    expect(res.averageDailyWage).toBe(100000);
    expect(res.severancePay).toBe(6000000);
  });

  it('전사 충당부채 합산 로직 검증', () => {
    const s1 = calculateSeverancePay({ joinDate: '2023-01-01', retireDate: '2026-01-01', recent3MonthsTotalWages: 9000000 });
    const s2 = calculateSeverancePay({ joinDate: '2025-06-01', retireDate: '2026-01-01', recent3MonthsTotalWages: 9000000 });
    expect(s1.severancePay + s2.severancePay).toBe(s1.severancePay);
    expect(s2.severancePay).toBe(0);
  });
});

describe('HR Severance Provision API Routes (/api/hr/severance/provision)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.adminDb.runTransaction = vi.fn(async (cb: any) => cb(mocks.createTx()));
  });

  it('OTP 등록 사용자 + claim 없음 → 401 MFA_REQUIRED 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ error: 'MFA_REQUIRED', status: 401 });
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ set: setMock })) })) })) });
    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST', headers: { Authorization: 'Bearer test-token' }, body: JSON.stringify({ provision_amount: 1000000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('MFA_REQUIRED');
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('severance: 사원 권한 없음 → 403', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'staff-normal', userData: { company_code: 'COMP-A', role: 'member', rank: '사원' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', { headers: { Authorization: 'Bearer test-token' } });
    expect((await GET(req)).status).toBe(403);
  });

  it('GET: 대표 권한 및 급여 없는 직원 제외("급여 정보 없음") 검증', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'ceo-1', userData: { company_code: 'COMP-A', role: 'master', rank: '대표' }, status: 200 });
    const staffDocs = [
      { id: 'user-with-salary', data: () => ({ name: '정직원', company_code: 'COMP-A', join_date: '2024-01-01', base_salary: 4000000 }) },
      { id: 'user-no-salary', data: () => ({ name: '신규직원', company_code: 'COMP-A', join_date: '2024-01-01', base_salary: null, salary: undefined }) },
    ];
    mocks.adminDb.collection.mockImplementation((col: string) => col === 'Users' ? { where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: staffDocs, size: 2 }) })) } : {});

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', { headers: { Authorization: 'Bearer test-token' } });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.staff_list).toHaveLength(2);
    const noSalary = body.staff_list.find((s: any) => s.staff_id === 'user-no-salary');
    expect(noSalary.salary_info).toBe('급여 정보 없음');
    expect(noSalary.severance_pay).toBe(0);
    expect(noSalary.is_eligible).toBe(false);
  });

  it('POST: 사원 권한 없음 → 403 및 거부 시 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'staff-normal', userData: { company_code: 'COMP-A', role: 'member', rank: '사원' }, status: 200 });
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ set: setMock })) })) })) });
    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST', headers: { Authorization: 'Bearer test-token' }, body: JSON.stringify({ provision_amount: 1000000 }),
    });
    expect((await POST(req)).status).toBe(403);
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('POST: 대표자 정상 설정 → 200 성공 및 JournalEntries 1회 작성', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'ceo-1', userData: { company_code: 'COMP-A', role: 'master', rank: '대표' }, status: 200 });
    const setMock = vi.fn();
    mocks.adminDb.collection.mockImplementation((col: string) => {
      if (col === 'Companies') {
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'JournalEntries') {
                return { doc: vi.fn(() => ({ id: 'entry-123', set: setMock })) };
              }
              if (subCol === 'System_Idempotency_Logs') {
                return {
                  doc: vi.fn(() => ({
                    id: 'idemp-1',
                    get: vi.fn(async () => ({ exists: false })),
                    set: vi.fn(),
                  })),
                };
              }
              return { doc: vi.fn(() => ({ id: 'misc', set: vi.fn(), get: vi.fn(async () => ({ exists: false })) })) };
            }),
          })),
        };
      }
      return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'entry-123', set: setMock })) })) })) };
    });
    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-token',
        'Idempotency-Key': 'key-provision-valid-01',
      },
      body: JSON.stringify({ provision_amount: 5000000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledWith(expect.objectContaining({
      created_by: 'ceo-1',
      total_amount: 5000000,
      source: 'SEVERANCE_PROVISION',
      lines: [
        expect.objectContaining({ account_code: '806', debit: 5000000, credit: 0 }),
        expect.objectContaining({ account_code: '295', debit: 0, credit: 5000000 }),
      ],
    }));
  });

  it('POST: Idempotency-Key 헤더 없음 → 400', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'ceo-1', userData: { company_code: 'COMP-A', role: 'master', rank: '대표' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({ provision_amount: 5000000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Idempotency-Key');
  });

  it('GET: 입사일(join_date) 없는 직원은 계산에서 건너뛰고 missing_join_date_staff 목록으로 반환 (오늘로 대체 금지)', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'ceo-1', userData: { company_code: 'COMP-A', role: 'master', rank: '대표' }, status: 200 });
    const staffDocs = [
      { id: 'user-valid', data: () => ({ name: '입사자', company_code: 'COMP-A', join_date: '2023-01-01', base_salary: 3000000 }) },
      { id: 'user-missing-join', data: () => ({ name: '미입력자', company_code: 'COMP-A', base_salary: 3000000 }) },
    ];
    mocks.adminDb.collection.mockImplementation((col: string) => col === 'Users' ? { where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: staffDocs, size: 2 }) })) } : {});

    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', { headers: { Authorization: 'Bearer test-token' } });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.staff_list).toHaveLength(1);
    expect(body.staff_list[0].staff_id).toBe('user-valid');
    expect(body.missing_join_date_staff).toHaveLength(1);
    expect(body.missing_join_date_staff[0].staff_id).toBe('user-missing-join');
    expect(body.missing_join_date_staff[0].join_date_missing).toBe(true);
    expect(body.join_date_missing_count).toBe(1);
  });
});

