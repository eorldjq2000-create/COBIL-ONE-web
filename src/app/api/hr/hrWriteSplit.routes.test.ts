import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mocks, mockDb } = vi.hoisted(() => {
  let writeCount = 0;
  const mockDoc = (id = 'doc-1') => ({
    id,
    get: vi.fn(async () => ({ exists: true, id, data: () => ({ company_code: 'COMP-1', branch: 'HQ', user_name: '대상직원' }) })),
    set: vi.fn(async () => { writeCount++; return {}; }),
    update: vi.fn(async () => { writeCount++; return {}; }),
  });

  const mockCollection: any = () => ({
    doc: vi.fn((id?: string) => mockDoc(id || 'doc-auto')),
    add: vi.fn(async () => { writeCount++; return { id: 'added-1' }; }),
    orderBy: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [] })) })),
    where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [] })) })),
    get: vi.fn(async () => ({ docs: [] })),
  });

  const mockDb: any = {
    collection: vi.fn((name: string) => (name === 'Companies'
      ? { doc: vi.fn(() => ({ collection: vi.fn(() => mockCollection()) })) }
      : mockCollection())),
    batch: vi.fn(() => ({
      set: vi.fn(() => { writeCount++; }), update: vi.fn(() => { writeCount++; }), commit: vi.fn(async () => { writeCount++; }),
    })),
    runTransaction: vi.fn(async (cb: any) => cb({
      get: vi.fn(async () => ({ exists: true, data: () => ({}) })),
      set: vi.fn(() => { writeCount++; }), update: vi.fn(() => { writeCount++; }),
    })),
  };

  return {
    mocks: {
      verifyUser: vi.fn(), logWORMEvent: vi.fn(), logAuditAction: vi.fn(),
      getWriteCount: () => writeCount, resetWriteCount: () => { writeCount = 0; },
    },
    mockDb,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb, adminDb: mockDb }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mockDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'ts') } }));

import { POST as contractsPost } from './contracts/route';
import { POST as educationPost } from './education/route';
import { POST as leaveAdjustPost } from './leave/adjust/route';
import { POST as recruitingPost } from './recruiting/route';
import { POST as wbsPost } from './wbs-timesheet/route';
import { GET as staffInvitesGet } from './staff-invites/route';

describe('P1 hrWriteSplit route tests (§3-3 #29~31)', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.resetWriteCount(); });

  const hvUser = {
    status: 200, uid: 'hv-user',
    userData: { uid: 'hv-user', company_code: 'COMP-1', branch: 'HQ', role: 'staff', rank: '과장', custom_permissions: { canViewHR: true } },
  };
  const hwUser = {
    status: 200, uid: 'hw-user',
    userData: { uid: 'hw-user', company_code: 'COMP-1', branch: 'HQ', role: 'staff', rank: '과장', custom_permissions: { canWriteHR: true } },
  };

  const req = (url: string, body: any) =>
    new NextRequest(`http://localhost:3000${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('#29 contracts POST: canViewHR 403 & 0 write / canWriteHR 201 통과', async () => {
    const payload = {
      action: 'CREATE', employee_uid: 'emp-1', contract_type: '정규직', start_date: '2026-01-01',
      wage_type: '월급', wage_amount: 3000000, work_hours_per_week: 40, duties: '개발',
    };
    mocks.verifyUser.mockResolvedValue(hvUser);
    const resHv = await contractsPost(req('/api/hr/contracts', payload));
    expect(resHv.status).toBe(403);
    expect(mocks.getWriteCount()).toBe(0);

    mocks.verifyUser.mockResolvedValue(hwUser);
    const resHw = await contractsPost(req('/api/hr/contracts', payload));
    expect(resHw.status).toBe(201);
    expect(mocks.getWriteCount()).toBeGreaterThan(0);
  });

  it('#29 education POST: canViewHR 403 & 0 write / canWriteHR 201 통과', async () => {
    const payload = { action: 'REGISTER_NEW_HIRE_EDUCATION', payload: { employee_id: 'emp-1', duty_assignment_date: '2026-10-10' } };
    mocks.verifyUser.mockResolvedValue(hvUser);
    const resHv = await educationPost(req('/api/hr/education', payload));
    expect(resHv.status).toBe(403);
    expect(mocks.getWriteCount()).toBe(0);

    mocks.verifyUser.mockResolvedValue(hwUser);
    const resHw = await educationPost(req('/api/hr/education', payload));
    expect(resHw.status).toBe(201);
    expect(mocks.getWriteCount()).toBeGreaterThan(0);
  });

  it('#29 leave/adjust POST: canViewHR 403 & 0 write / canWriteHR 는 권한 통과 뒤 410(PG 이관) & 0 write', async () => {
    const payload = { uid: 'emp-1', bucket: 'ANNUAL', hours: 8, effective_date: '2026-10-07', reason: '조정' };
    mocks.verifyUser.mockResolvedValue(hvUser);
    const resHv = await leaveAdjustPost(req('/api/hr/leave/adjust', payload));
    expect(resHv.status).toBe(403);
    expect(mocks.getWriteCount()).toBe(0);

    mocks.verifyUser.mockResolvedValue(hwUser);
    const resHw = await leaveAdjustPost(req('/api/hr/leave/adjust', payload));
    expect(resHw.status).toBe(410);
    expect((await resHw.json()).code).toBe('LEAVE_MOVED_TO_PG');
    expect(mocks.getWriteCount()).toBe(0);
  });

  it('#29 recruiting POST: canViewHR 403 & 0 write / canWriteHR 200 통과', async () => {
    const payload = { action: 'CREATE_TEMPLATE', payload: { templateName: '템플릿', questions: ['q1'] } };
    mocks.verifyUser.mockResolvedValue(hvUser);
    const resHv = await recruitingPost(req('/api/hr/recruiting', payload));
    expect(resHv.status).toBe(403);
    expect(mocks.getWriteCount()).toBe(0);

    mocks.verifyUser.mockResolvedValue(hwUser);
    const resHw = await recruitingPost(req('/api/hr/recruiting', payload));
    expect(resHw.status).toBe(200);
    expect(mocks.getWriteCount()).toBeGreaterThan(0);
  });

  it('#31 recruiting POST: 매트릭스로만 canViewHR가 켜진 직급도 쓰기 403 & 0 write', async () => {
    const matrixUser = {
      status: 200, uid: 'matrix-user',
      userData: {
        uid: 'matrix-user', company_code: 'COMP-1', role: 'staff', rank: '과장',
        custom_permissions: {}, rankPermissionMatrix: { 과장: { canViewHR: true } },
      },
    };
    mocks.verifyUser.mockResolvedValue(matrixUser);
    const payload = { action: 'CREATE_TEMPLATE', payload: { templateName: '템플릿', questions: ['q1'] } };
    const res = await recruitingPost(req('/api/hr/recruiting', payload));
    expect(res.status).toBe(403);
    expect(mocks.getWriteCount()).toBe(0);
  });

  it('#29 wbs-timesheet POST: canViewHR 403 & 0 write / canWriteHR 201 통과', async () => {
    const payload = {
      action: 'CREATE_TASK', project_id: 'p-1', project_name: 'P', task_name: 'T', assignee_uid: 'emp-1', planned_hours: 5,
    };
    mocks.verifyUser.mockResolvedValue(hvUser);
    const resHv = await wbsPost(req('/api/hr/wbs-timesheet', payload));
    expect(resHv.status).toBe(403);
    expect(mocks.getWriteCount()).toBe(0);

    mocks.verifyUser.mockResolvedValue(hwUser);
    const resHw = await wbsPost(req('/api/hr/wbs-timesheet', payload));
    expect(resHw.status).toBe(201);
    expect(mocks.getWriteCount()).toBeGreaterThan(0);
  });

  it('#30 staff-invites GET: canViewHR 로 200 통과', async () => {
    mocks.verifyUser.mockResolvedValue(hvUser);
    const getReq = new NextRequest('http://localhost:3000/api/hr/staff-invites', { method: 'GET' });
    const res = await staffInvitesGet(getReq);
    expect(res.status).toBe(200);
  });
});
