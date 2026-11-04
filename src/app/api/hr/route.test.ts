import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

const adminSession = {
  status: 200,
  uid: 'USR_HR_ADMIN',
  userData: { company_code: 'COMP_A', role: 'admin' },
};

describe('POST /api/hr', () => {
  let store: Record<string, any>;
  let writes: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    store = {};
    writes = [];

    const fakeDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => {
          const docPath = `${colName}/${docId}`;
          return {
            path: docPath, id: docId,
            collection: (subCol: string) => ({
              doc: (subId?: string) => ({ path: `${docPath}/${subCol}/${subId || 'AUTO'}`, id: subId || 'AUTO' }),
            }),
          };
        },
      }),
      runTransaction: async (cb: (tx: any) => Promise<any>) => {
        const tx = {
          get: async (ref: any) => ({ exists: ref.path in store, data: () => store[ref.path] }),
          set: (ref: any, data: any) => { writes.push({ op: 'set', path: ref.path, data }); store[ref.path] = data; },
          delete: (ref: any) => { writes.push({ op: 'delete', path: ref.path }); delete store[ref.path]; },
        };
        return cb(tx);
      },
    };

    mocks.getAdminDb.mockReturnValue(fakeDb);
    mocks.verifyUser.mockResolvedValue(adminSession);
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/hr', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자 요청 시 401을 반환하고 DB 쓰기가 발생하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(createReq({ action: 'PURGE_EXPIRED_APPLICATIONS', payload: { applicationIds: ['APP_1'] } }));
    expect(res.status).toBe(401);
    expect(writes).toHaveLength(0);
  });

  it('company_code 누락 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_NO_COMP', userData: { role: 'admin' } });
    const res = await POST(createReq({ action: 'PURGE_EXPIRED_APPLICATIONS', payload: { applicationIds: ['APP_1'] } }));
    expect(res.status).toBe(401);
    expect(writes).toHaveLength(0);
  });

  it('일반 직원은 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_STAFF', userData: { company_code: 'COMP_A', role: 'staff' } });
    const res = await POST(createReq({ action: 'REGISTER_NEW_HIRE_EDUCATION', payload: { hireData: { employee_id: 'E1', duty_assignment_date: '2026-11-01' } } }));
    expect(res.status).toBe(403);
    expect(writes).toHaveLength(0);
  });

  it('canViewAllPayroll 만 가진 직원은 403을 반환한다 (D1: 승격 방지)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_PAYROLL',
      userData: { company_code: 'COMP_A', role: 'staff', custom_permissions: { canViewAllPayroll: true } },
    });
    const res = await POST(createReq({ action: 'REGISTER_NEW_HIRE_EDUCATION', payload: { hireData: { employee_id: 'E1', duty_assignment_date: '2026-11-01' } } }));
    expect(res.status).toBe(403);
    expect(writes).toHaveLength(0);
  });

  it('구형 대문자 role (HR_MANAGER, ADMIN, DIRECTOR) 은 403을 반환한다 (반전 검증)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_LEGACY', userData: { company_code: 'COMP_A', role: 'HR_MANAGER' } });
    const res = await POST(createReq({ action: 'REGISTER_NEW_HIRE_EDUCATION', payload: { hireData: { employee_id: 'E1', duty_assignment_date: '2026-11-01' } } }));
    expect(res.status).toBe(403);
    expect(writes).toHaveLength(0);
  });

  it('canWriteHR 권한을 가진 직원은 허용된다 (200)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_HR_STAFF',
      userData: { company_code: 'COMP_A', role: 'staff', custom_permissions: { canWriteHR: true } },
    });
    const res = await POST(createReq({
      action: 'REGISTER_NEW_HIRE_EDUCATION',
      payload: { hireData: { employee_id: 'EMP_01', duty_assignment_date: '2026-11-01' } },
    }));
    expect(res.status).toBe(200);
    expect(writes.filter((w) => w.op === 'set')).toHaveLength(2);
  });

  it('master 권한 사용자도 허용된다 (200)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_MASTER',
      userData: { company_code: 'COMP_A', role: 'master' },
    });
    const res = await POST(createReq({
      action: 'REGISTER_NEW_HIRE_EDUCATION',
      payload: { hireData: { employee_id: 'EMP_02', duty_assignment_date: '2026-11-01' } },
    }));
    expect(res.status).toBe(200);
  });

  it('PURGE_EXPIRED_APPLICATIONS: 권한자여도 410 반환 및 DB 삭제 0회 (경로 오류로 비활성화)', async () => {
    const res = await POST(createReq({ action: 'PURGE_EXPIRED_APPLICATIONS', payload: { applicationIds: ['APP_01', 'APP_02'] } }));
    expect(res.status).toBe(410);
    const json = await res.json();
    expect(json.code).toBe('PURGE_TARGET_INVALID');
    expect(json.error).toBe('파기 대상 경로가 잘못되어 이 기능은 비활성화되었습니다.');
    expect(writes).toHaveLength(0);
  });

  it('지원되지 않는 action 요청 시 400을 반환한다', async () => {
    const res = await POST(createReq({ action: 'INVALID_HR_ACTION', payload: {} }));
    expect(res.status).toBe(400);
  });

  it('정상 경로 2: REGISTER_NEW_HIRE_EDUCATION - 안전보건교육 및 법정의무교육 이원화 스케줄링', async () => {
    const res = await POST(createReq({
      action: 'REGISTER_NEW_HIRE_EDUCATION',
      payload: { hireData: { employee_id: 'EMP_01', duty_assignment_date: '2026-11-01' } },
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.safetyDeadline).toBe('2026-10-31');
    expect(json.generalDeadline).toBe('2026-12-31');
    expect(writes.filter((w) => w.op === 'set')).toHaveLength(2);
  });

  it('정상 경로 3: VALIDATE_OCR_CERTIFICATE - 당해 연도 및 2026_V1 교안 정합성 통과', async () => {
    const res = await POST(createReq({
      action: 'VALIDATE_OCR_CERTIFICATE',
      payload: {
        ocrParsedData: { completion_date: `${new Date().getFullYear()}-05-10`, course_version: '2026_V1' },
      },
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
  });

  it('VALIDATE_OCR_CERTIFICATE: 수료 연도 불일치 또는 구버전 교안이면 400 반환', async () => {
    const res1 = await POST(createReq({ action: 'VALIDATE_OCR_CERTIFICATE', payload: { ocrParsedData: { completion_date: '2020-05-10', course_version: '2026_V1' } } }));
    expect(res1.status).toBe(400);

    const res2 = await POST(createReq({ action: 'VALIDATE_OCR_CERTIFICATE', payload: { ocrParsedData: { completion_date: `${new Date().getFullYear()}-05-10`, course_version: '2024_V1' } } }));
    expect(res2.status).toBe(400);
  });
});
