import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createRequest: vi.fn(),
  processRequest: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/approval.service', () => ({
  approvalService: { createRequest: mocks.createRequest, processRequest: mocks.processRequest },
}));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { POST } from './approve/route';
import { GET } from './docs/route';

describe('AP-1 Route Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST /api/approval/approve - AP-1 Extensions', () => {
    it('passes Idempotency-Key header to createRequest', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
      mocks.createRequest.mockResolvedValue({ approvalId: 'appr-1' });

      const req = new NextRequest('http://localhost/api/approval/approve', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'idemp-key-123' },
        body: JSON.stringify({ action: 'CREATE', payload: { title: 'Test Request' } }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mocks.createRequest).toHaveBeenCalledWith(
        'COMP-A',
        expect.objectContaining({ title: 'Test Request', idempotency_key: 'idemp-key-123' }),
        'user-1'
      );
    });

    it('returns 409 IDEMPOTENCY_CONFLICT when key conflict happens', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
      const err = new Error('Idempotency key reused with different request');
      Object.assign(err, { status: 409, code: 'IDEMPOTENCY_CONFLICT' });
      mocks.createRequest.mockRejectedValue(err);

      const req = new NextRequest('http://localhost/api/approval/approve', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'conflict-key' },
        body: JSON.stringify({ action: 'CREATE', payload: { title: 'Different' } }),
      });

      const res = await POST(req);
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.code).toBe('IDEMPOTENCY_CONFLICT');
    });

    it('returns 400 PARALLEL_STEP_INVALID when approver count is invalid', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
      const err = new Error('Parallel step must have between 2 and 5 approvers');
      Object.assign(err, { status: 400, code: 'PARALLEL_STEP_INVALID' });
      mocks.createRequest.mockRejectedValue(err);

      const req = new NextRequest('http://localhost/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({ action: 'CREATE', payload: { title: 'Invalid Line' } }),
      });

      const res = await POST(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('PARALLEL_STEP_INVALID');
    });

    it('returns 403 MODULE_NOT_SUBSCRIBED when approval module missing', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' } });
      const err = new Error('Parallel approval requires approval module');
      Object.assign(err, { status: 403, code: 'MODULE_NOT_SUBSCRIBED' });
      mocks.createRequest.mockRejectedValue(err);

      const req = new NextRequest('http://localhost/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({ action: 'CREATE', payload: { title: 'No Module' } }),
      });

      const res = await POST(req);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.code).toBe('MODULE_NOT_SUBSCRIBED');
    });

    it('returns 200 ALREADY_COMPLETED on ANY mode second approval', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-2', userData: { company_code: 'COMP-A' } });
      mocks.processRequest.mockResolvedValue({
        success: true,
        code: 'ALREADY_COMPLETED',
        message: 'Step already completed by another approver',
      });

      const req = new NextRequest('http://localhost/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({ approvalId: 'appr-1', approvalAction: 'APPROVED', comment: 'Me too' }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.code).toBe('ALREADY_COMPLETED');
    });

    it('returns 403 NOT_YOUR_TURN when non-turn approver acts', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-3', userData: { company_code: 'COMP-A' } });
      const err = new Error('Not your turn to approve');
      Object.assign(err, { status: 403, code: 'NOT_YOUR_TURN' });
      mocks.processRequest.mockRejectedValue(err);

      const req = new NextRequest('http://localhost/api/approval/approve', {
        method: 'POST',
        body: JSON.stringify({ approvalId: 'appr-1', approvalAction: 'APPROVED' }),
      });

      const res = await POST(req);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.code).toBe('NOT_YOUR_TURN');
    });
  });

  describe('GET /api/approval/docs - AP-1 Extensions', () => {
    it('strips signature stamp URLs when slim=1', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', role: 'admin', is_approved: true },
      });
      mocks.checkViewPermission.mockResolvedValue(true);

      const sampleDoc = {
        id: 'doc-with-stamps',
        requester_uid: 'user-1',
        requester_stamp_url: 'data:image/png;base64,REQSTAMP',
        created_at: 1727481600000,
        approval_line: [
          {
            uid: 'u-1',
            stamp_url: 'data:image/png;base64,STEPSTAMP',
            approvers: [
              { uid: 'u-1', stamp_url: 'data:image/png;base64,APP1STAMP' },
              { uid: 'u-2', stamp_url: 'data:image/png;base64,APP2STAMP' },
            ],
          },
        ],
      };

      const qMock = {
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue({
          size: 1,
          docs: [{ id: sampleDoc.id, data: () => sampleDoc }],
        }),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => qMock),
            get: vi.fn().mockResolvedValue({ exists: false }),
          })),
        })),
      });

      const req = new NextRequest('http://localhost/api/approval/docs?month=2026-09&slim=1');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      const returnedDoc = json.docs[0];
      expect(returnedDoc.requester_stamp_url).toBeUndefined();
      expect(returnedDoc.approval_line[0].stamp_url).toBeUndefined();
      expect(returnedDoc.approval_line[0].approvers[0].stamp_url).toBeUndefined();
    });
  });
});
