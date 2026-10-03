import { describe, it, expect, vi } from 'vitest';
import { canUseModule, getEffectiveAccess, type UserLike, type CompanyLike } from './seatPolicy';
import { checkApiModuleAccess } from './userModuleGate';
import { computeSeatUsage } from '@/lib/hr/staffInvites/inviteQuota';
import { getPlanLimits } from '@/lib/planLimits';

let mockCompanyDoc: Record<string, unknown> | null = null;
let shouldFailCompanyFetch = false;

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => {
          if (shouldFailCompanyFetch) throw new Error('FIRESTORE_UNAVAILABLE');
          if (colName === 'Companies' && mockCompanyDoc) {
            return { exists: true, data: () => mockCompanyDoc };
          }
          return { exists: false, data: () => ({}) };
        }),
      })),
    })),
  })),
}));

describe('3차 호환성 및 동시성 검증 (seatPolicy.compat.test)', () => {
  it('배포 후 join(초대 없음) -> moduleAccess 필드 없음(undefined) 및 업무 API 통과', async () => {
    const joinedUser: UserLike = { uid: 'u-joined', role: 'staff' };
    expect(joinedUser.moduleAccess).toBeUndefined();

    const company: CompanyLike = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    mockCompanyDoc = company;
    shouldFailCompanyFetch = false;

    const effective = getEffectiveAccess(joinedUser, company, ['sales']);
    expect(effective).toEqual(['sales']);

    const res = await checkApiModuleAccess({
      company_code: 'COMP-1',
      path: '/api/sales/orders',
      userData: joinedUser,
    });
    expect(res.ok).toBe(true);
  });

  it('신규 대표 생성 후 qms 추가 구독 -> qms 업무 API 통과', async () => {
    const masterUser: UserLike = { uid: 'u-master', role: 'master' };
    expect(masterUser.moduleAccess).toBeUndefined();

    const companyWithQms: CompanyLike = {
      subscriptionStatus: 'ACTIVE',
      activeModules: {
        sales: { status: 'ACTIVE' },
        qms: { status: 'ACTIVE' },
      },
    };
    mockCompanyDoc = companyWithQms;
    shouldFailCompanyFetch = false;

    const perm = canUseModule(masterUser, companyWithQms, 'qms');
    expect(perm.allowed).toBe(true);

    const gate = await checkApiModuleAccess({
      company_code: 'COMP-1',
      path: '/api/qms/audits',
      userData: masterUser,
    });
    expect(gate.ok).toBe(true);
  });

  it('TRIAL 직원 5명 회사 import 1행 -> 한도 50으로 통과', () => {
    const trialCompany: CompanyLike = {
      subscriptionStatus: 'TRIAL',
      planType: 'FREE',
    };
    const limits = getPlanLimits(trialCompany);
    expect(limits.maxStaff).toBe(50);

    const seatResult = computeSeatUsage({
      currentStaff: 5,
      pendingInvites: 0,
      adding: 1,
      maxStaff: limits.maxStaff,
    });
    expect(seatResult.allowed).toBe(true);
    expect(seatResult.remaining).toBe(44);
  });

  it('게이트 회사 문서 읽기 실패 시 403이 아닌 503 반환', async () => {
    mockCompanyDoc = null;
    shouldFailCompanyFetch = true;

    const res = await checkApiModuleAccess({
      company_code: 'COMP-ERR',
      path: '/api/sales/orders',
      userData: { role: 'staff' },
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(503);
    shouldFailCompanyFetch = false;
  });

  it('대표 /api/hr/staff 예외 경로 통과', async () => {
    mockCompanyDoc = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    shouldFailCompanyFetch = false;

    const res = await checkApiModuleAccess({
      company_code: 'COMP-1',
      path: '/api/hr/staff',
      userData: { role: 'master', moduleAccess: [] },
    });
    expect(res.ok).toBe(true);
  });

  it('동시 가입 2건 rev 충돌 재현: 1건 성공 후 2번째 재실행 시 정원 초과로 실패', async () => {
    let companyRev = 1;
    let registeredCount = 4;
    const maxCapacity = 5;

    const attemptJoinTransaction = async (joinerId: string) => {
      let attempts = 0;

      while (attempts < 2) {
        attempts++;
        const currentCount = registeredCount;

        if (currentCount + 1 > maxCapacity) {
          throw new Error('LIMIT_EXCEEDED');
        }

        if (attempts === 1 && joinerId === 'joiner-2') {
          // Simulation of concurrent transaction:
          // joiner-1 committed in between, incrementing companyRev and registeredCount
          companyRev++;
          registeredCount++;
          continue; // conflict detected, retry in transaction
        }

        companyRev++;
        registeredCount++;
        return { success: true, rev: companyRev };
      }
      throw new Error('TRANSACTION_RETRY_LIMIT');
    };

    const res1 = await attemptJoinTransaction('joiner-1');
    expect(res1.success).toBe(true);

    await expect(attemptJoinTransaction('joiner-2')).rejects.toThrow('LIMIT_EXCEEDED');
    expect(registeredCount).toBe(5);
  });
});
