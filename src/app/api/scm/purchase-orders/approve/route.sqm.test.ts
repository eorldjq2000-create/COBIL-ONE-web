import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn();
  const collection = vi.fn();
  const adminDb = { collection, runTransaction };
  return { verifyUser: vi.fn(), getAdminDb: vi.fn(() => adminDb), checkWritePermission: vi.fn(), transaction, adminDb };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));

import { POST } from './route';

describe('POST /api/scm/purchase-orders/approve - SQM Guard', () => {
  const poRef = { id: 'po-1', update: vi.fn(), get: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.adminDb.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({ doc: vi.fn(() => poRef) })),
        get: vi.fn(async () => ({ exists: false, data: () => ({}) })),
      })),
    }));
  });

  const sendReq = (poId = 'po-1') =>
    POST(new NextRequest('http://localhost:3000/api/scm/purchase-orders/approve', {
      method: 'POST',
      body: JSON.stringify({ poId, action: 'approve' }),
    }));

  it('1. branch manager approving APPROVAL flagged PO -> 403 + 0 updates', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'mgr-1',
      userData: { company_code: 'company-a', role: 'staff', rank: '지점장', branch: 'BRANCH-1', is_approved: true },
    });

    const poData = {
      status: 'PENDING_APPROVAL',
      branch: 'BRANCH-1',
      created_by: 'creator-99',
      sqm_flag: true,
      sqm_policy: 'APPROVAL',
      approval_line: [{ uid: 'mgr-1', name: '지점장', rank: '지점장', status: 'PENDING' }],
      current_step_index: 0,
    };

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === poRef) return { exists: true, data: () => poData };
      return { exists: false, data: () => ({}) };
    });

    const res = await sendReq();
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('품질 경고 공급사 발주는 본사(이사 이상) 승인이 필요합니다.');
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('2. HQ director approving APPROVAL flagged PO -> 200 + updates PO', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'hq-dir-1',
      userData: { company_code: 'company-a', role: 'staff', rank: '이사', branch: 'HQ', is_approved: true },
    });

    const poData = {
      status: 'PENDING_APPROVAL',
      branch: 'BRANCH-1',
      created_by: 'creator-99',
      sqm_flag: true,
      sqm_policy: 'APPROVAL',
      approval_line: [{ uid: 'mgr-1', name: '지점장', rank: '지점장', status: 'PENDING' }],
      current_step_index: 0,
    };

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === poRef) return { exists: true, data: () => poData };
      return { exists: false, data: () => ({}) };
    });

    const res = await sendReq();
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalled();
  });

  it('3. branch manager approving WARN flagged PO -> 200 allowed', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'mgr-1',
      userData: { company_code: 'company-a', role: 'staff', rank: '지점장', branch: 'BRANCH-1', is_approved: true },
    });

    const poData = {
      status: 'PENDING_APPROVAL',
      branch: 'BRANCH-1',
      created_by: 'creator-99',
      sqm_flag: true,
      sqm_policy: 'WARN',
      approval_line: [{ uid: 'mgr-1', name: '지점장', rank: '지점장', status: 'PENDING' }],
      current_step_index: 0,
    };

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === poRef) return { exists: true, data: () => poData };
      return { exists: false, data: () => ({}) };
    });

    const res = await sendReq();
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalled();
  });

  it('4. unflagged PO continues with normal approval flow -> 200', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'mgr-1',
      userData: { company_code: 'company-a', role: 'staff', rank: '지점장', branch: 'BRANCH-1', is_approved: true },
    });

    const poData = {
      status: 'PENDING_APPROVAL',
      branch: 'BRANCH-1',
      created_by: 'creator-99',
      approval_line: [{ uid: 'mgr-1', name: '지점장', rank: '지점장', status: 'PENDING' }],
      current_step_index: 0,
    };

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === poRef) return { exists: true, data: () => poData };
      return { exists: false, data: () => ({}) };
    });

    const res = await sendReq();
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalled();
  });
});
