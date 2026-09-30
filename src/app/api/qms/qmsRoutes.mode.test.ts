import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const dbCalls = { get: 0, set: 0, update: 0, runTransaction: 0 };
const makeDocRef = () => {
  const ref: any = {
    get: vi.fn(async () => {
      dbCalls.get++;
      return { exists: false, data: () => ({}) };
    }),
    set: vi.fn(async () => { dbCalls.set++; }),
    update: vi.fn(async () => { dbCalls.update++; }),
    collection: vi.fn(() => makeCollRef()),
    orderBy: vi.fn(() => ref),
    limit: vi.fn(() => ref),
    where: vi.fn(() => ref),
  };
  return ref;
};
const makeCollRef = () => {
  const ref: any = {
    doc: vi.fn(() => makeDocRef()),
    get: vi.fn(async () => {
      dbCalls.get++;
      return { docs: [], empty: true };
    }),
    orderBy: vi.fn(() => ref),
    limit: vi.fn(() => ref),
    where: vi.fn(() => ref),
  };
  return ref;
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => makeCollRef()),
    runTransaction: vi.fn(async () => { dbCalls.runTransaction++; }),
  })),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({
    status: 200,
    uid: 'emp-1',
    userData: { company_code: 'COMP-A', role: 'staff', rank: '사원' },
  })),
}));

vi.mock('@/lib/moduleEntitlement', () => ({
  checkModuleEntitlement: vi.fn(async () => ({ allowed: true })),
}));

const { mockCheckViewPermission, mockCheckWritePermission } = vi.hoisted(() => ({
  mockCheckViewPermission: vi.fn(),
  mockCheckWritePermission: vi.fn(),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mockCheckViewPermission,
  checkWritePermission: mockCheckWritePermission,
}));

import { GET as ncrsGet, POST as ncrsPost, PATCH as ncrsPatch } from './ncrs/route';
import { POST as escalateCapaPost } from './ncrs/[id]/escalate-capa/route';
import { GET as inspGet, POST as inspPost, PATCH as inspPatch } from './inspections/route';
import { GET as capasGet, POST as capasPost, PATCH as capasPatch } from './capas/route';
import { POST as coaPost } from './coa/route';
import { GET as sqmGet } from './sqm/route';
import { GET as instrumentsGet } from './instruments/route';
import { GET as calGet } from './instruments/calibrations/route';

const postReq = (url: string) =>
  new NextRequest(url, { method: 'POST', body: '{}' });

const patchReq = (url: string) =>
  new NextRequest(url, { method: 'PATCH', body: '{}' });

const getReq = (url: string) =>
  new NextRequest(url, { method: 'GET' });

interface TestCase {
  name: string;
  mode: 'view' | 'write';
  run: () => Promise<Response>;
}

const cases: TestCase[] = [
  { name: 'ncrs GET', mode: 'view', run: () => ncrsGet(getReq('http://localhost:3000/api/qms/ncrs')) },
  { name: 'ncrs POST', mode: 'write', run: () => ncrsPost(postReq('http://localhost:3000/api/qms/ncrs')) },
  { name: 'ncrs PATCH', mode: 'write', run: () => ncrsPatch(patchReq('http://localhost:3000/api/qms/ncrs')) },
  {
    name: 'escalate-capa POST',
    mode: 'write',
    run: () => escalateCapaPost(
      postReq('http://localhost:3000/api/qms/ncrs/n-1/escalate-capa'),
      { params: Promise.resolve({ id: 'n-1' }) }
    ),
  },
  { name: 'inspections GET (list)', mode: 'view', run: () => inspGet(getReq('http://localhost:3000/api/qms/inspections')) },
  {
    name: 'inspections GET (detail)',
    mode: 'view',
    run: () => inspGet(getReq('http://localhost:3000/api/qms/inspections?inspectionId=insp-1')),
  },
  { name: 'inspections POST', mode: 'write', run: () => inspPost(postReq('http://localhost:3000/api/qms/inspections')) },
  { name: 'inspections PATCH', mode: 'write', run: () => inspPatch(patchReq('http://localhost:3000/api/qms/inspections')) },
  { name: 'capas GET', mode: 'view', run: () => capasGet(getReq('http://localhost:3000/api/qms/capas')) },
  { name: 'capas POST', mode: 'write', run: () => capasPost(postReq('http://localhost:3000/api/qms/capas')) },
  { name: 'capas PATCH', mode: 'write', run: () => capasPatch(patchReq('http://localhost:3000/api/qms/capas')) },
  { name: 'coa POST', mode: 'write', run: () => coaPost(postReq('http://localhost:3000/api/qms/coa')) },
  { name: 'sqm GET', mode: 'view', run: () => sqmGet(getReq('http://localhost:3000/api/qms/sqm?supplierId=s-1')) },
  { name: 'instruments GET', mode: 'view', run: () => instrumentsGet(getReq('http://localhost:3000/api/qms/instruments')) },
  {
    name: 'calibrations GET',
    mode: 'view',
    run: () => calGet(getReq('http://localhost:3000/api/qms/instruments/calibrations?instrumentId=inst-1')),
  },
];

describe('QMS Routes Mode-Specific Permission Suite (14 handlers(15 cases))', () => {
  beforeEach(() => {
    dbCalls.get = 0;
    dbCalls.set = 0;
    dbCalls.update = 0;
    dbCalls.runTransaction = 0;
    mockCheckViewPermission.mockReset();
    mockCheckWritePermission.mockReset();
  });

  it.each(cases)('$name ($mode): 올바른 권한 모드 검증 및 403 거부', async ({ mode, run }) => {
    if (mode === 'write') {
      mockCheckViewPermission.mockResolvedValue(true);
      mockCheckWritePermission.mockResolvedValue(false);
    } else {
      mockCheckViewPermission.mockResolvedValue(false);
      mockCheckWritePermission.mockResolvedValue(true);
    }

    const res = await run();
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json).toEqual({ error: '품질 권한이 없습니다.' });

    if (mode === 'write') {
      expect(dbCalls.set).toBe(0);
      expect(dbCalls.update).toBe(0);
      expect(dbCalls.runTransaction).toBe(0);
    } else {
      expect(dbCalls.get).toBe(0);
    }
  });
});
