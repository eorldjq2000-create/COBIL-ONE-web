import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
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

describe('POST /api/scm/purchase-orders/approve', () => {
  const poRef = { id: 'po-1', update: vi.fn(), get: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.transaction.get.mockImplementation(async () => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      return { exists: false, data: () => ({}) };
    });
    mocks.transaction.set.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.update.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.delete.mockImplementation(() => { hasWritten = true; });
    poRef.get.mockImplementation(async () => ({ exists: true, data: () => ({ status: 'PENDING_APPROVAL', approval_line: [] }) }));
    poRef.update.mockImplementation(async () => {});
    mocks.adminDb.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({ doc: vi.fn(() => poRef) })),
        get: vi.fn(async () => ({ exists: false, data: () => ({}) })),
      })),
    }));
  });

  const sendReq = (action = 'approve') => POST(new NextRequest('http://localhost:3000/api/scm/purchase-orders/approve', { method: 'POST', body: JSON.stringify({ poId: 'po-1', action }) }));

  it('rejects an unauthenticated purchase-order approval before database access', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const response = await sendReq();
    expect(response.status).toBe(401);
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('rejects an authenticated user without purchase-order approval permission', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-1', userData: { company_code: 'company-a', role: 'staff', rank: '사원', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const response = await sendReq();
    expect(response.status).toBe(403);
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  const mockTxGet = (result: any) => {
    mocks.transaction.get.mockImplementation(async (ref?: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (typeof result === 'function') return result(ref);
      return result;
    });
  };

  it('returns 409 when attempting to approve a PO that is already RECEIVED', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin', rank: '대표', branch: 'HQ', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockTxGet({ exists: true, data: () => ({ status: 'RECEIVED', created_by: 'creator-1' }) });
    const response = await sendReq();
    expect(response.status).toBe(409);
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('returns 403 when a manager from a different branch attempts to approve branch PO', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-busan', userData: { company_code: 'COMP-A', role: 'user', rank: '차장', branch: 'BRANCH-BUSAN', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockTxGet({ exists: true, data: () => ({ status: 'PENDING_APPROVAL', branch_id: 'BRANCH-SEOUL', created_by: 'creator-seoul', approval_line: [{ uid: 'mgr-seoul', status: 'PENDING' }] }) });
    const response = await sendReq();
    expect(response.status).toBe(403);
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('returns 200 when CEO (대표) approves a PO from another branch', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'ceo-hq', userData: { company_code: 'COMP-A', role: 'user', rank: '대표', branch: 'HQ', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockTxGet({ exists: true, data: () => ({ status: 'PENDING_APPROVAL', branch_id: 'BRANCH-SEOUL', created_by: 'creator-seoul', approval_line: [{ uid: 'mgr-seoul', status: 'PENDING' }] }) });
    const response = await sendReq();
    expect(response.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalled();
  });

  it('returns 403 when a director with no branch attempts to approve branch PO', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'director-nobranch', userData: { company_code: 'COMP-A', role: 'user', rank: '이사', branch: '', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockTxGet({ exists: true, data: () => ({ status: 'PENDING_APPROVAL', branch_id: 'BRANCH-SEOUL', created_by: 'creator-seoul', approval_line: [{ uid: 'mgr-seoul', status: 'PENDING' }] }) });
    const response = await sendReq();
    expect(response.status).toBe(403);
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('returns 403 when a regular staff from the same branch attempts 24-hour proxy (not in subsequent line)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-seoul', userData: { company_code: 'COMP-A', role: 'user', rank: '사원', branch: 'BRANCH-SEOUL', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockTxGet({
      exists: true,
      data: () => ({ status: 'PENDING_APPROVAL', branch_id: 'BRANCH-SEOUL', created_by: 'creator-seoul', pending_since: new Date(Date.now() - 30 * 3600 * 1000), current_step_index: 0, approval_line: [{ uid: 'mgr-1', status: 'PENDING' }, { uid: 'mgr-2', status: 'PENDING' }] }),
    });
    const response = await sendReq();
    expect(response.status).toBe(403);
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('returns 200 when a subsequent approver in the approval line proxies after 24 hours', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-2', userData: { company_code: 'COMP-A', role: 'user', rank: '과장', branch: 'BRANCH-SEOUL', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockTxGet({
      exists: true,
      data: () => ({ status: 'PENDING_APPROVAL', branch_id: 'BRANCH-SEOUL', created_by: 'creator-seoul', pending_since: new Date(Date.now() - 25 * 3600 * 1000), current_step_index: 0, approval_line: [{ uid: 'mgr-1', status: 'PENDING' }, { uid: 'mgr-2', status: 'PENDING' }] }),
    });
    const response = await sendReq();
    expect(response.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalled();
  });

  it('returns 409 when attempting to reserve on an already completed PO', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-2', userData: { company_code: 'COMP-A', role: 'user', rank: '과장', branch: 'BRANCH-SEOUL', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    poRef.get.mockResolvedValue({ exists: true, data: () => ({ status: 'COMPLETED', approval_line: [] }) });
    const response = await sendReq('reserve');
    expect(response.status).toBe(409);
    expect(poRef.update).not.toHaveBeenCalled();
  });

  it('recognizes user "HQ" and PO "본사" as same branch and approves with 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'approver-hq', userData: { company_code: 'COMP-A', role: 'user', rank: '과장', branch: 'HQ', is_approved: true } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockTxGet({
      exists: true,
      data: () => ({ status: 'PENDING_APPROVAL', branch_id: '본사', created_by: 'creator-1', current_step_index: 0, approval_line: [{ uid: 'approver-hq', status: 'PENDING' }] }),
    });
    const response = await sendReq();
    expect(response.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalled();
  });
});
