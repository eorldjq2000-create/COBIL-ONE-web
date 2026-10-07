import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { GET, POST } from './route';

const postReq = (action: string, payload: any) =>
  new NextRequest('http://localhost:3000/api/hr/education', { method: 'POST', body: JSON.stringify({ action, payload }) });

describe('/api/hr/education', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await GET(new NextRequest('http://localhost:3000/api/hr/education'));
      expect(res.status).toBe(401);
    });

    it('returns employeeCount matching Users count, records, stats, and newHireAlerts', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A' } });
      const mockUsers = [
        { id: 'u1', data: () => ({ name: '김철수', company_code: 'COMP-A' }) },
        { id: 'u2', data: () => ({ name: '이영희', company_code: 'COMP-A' }) },
      ];
      const mockEdu = [
        { id: 'r1', data: () => ({ type: 'OCR_CERTIFICATE', status: 'PENDING_REVIEW' }) },
        { id: 'r2', data: () => ({ type: 'NEW_HIRE_EDUCATION', status: 'COMPLETED' }) },
        { id: 'r3', data: () => ({ type: 'NEW_HIRE_EDUCATION', status: 'SCHEDULED', employee_id: 'u2', duty_assignment_date: '2026-01-01' }) },
      ];
      mocks.mockDb.collection.mockImplementation((col: string) => {
        if (col === 'Users') return { where: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: mockUsers, size: 2 }) }) };
        return { doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ orderBy: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: mockEdu }) }) }) }) }) };
      });
      const res = await GET(new NextRequest('http://localhost:3000/api/hr/education'));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.employeeCount).toBe(2);
      expect(json.records).toHaveLength(3);
      expect(json.stats.pendingReviewCount).toBe(1);
      expect(json.stats.completedCount).toBe(1);
      expect(json.newHireAlerts).toHaveLength(1);
      expect(json.newHireAlerts[0].employee_name).toBe('이영희');
      expect(json.employees).toHaveLength(2);
    });
  });

  describe('POST REGISTER_NEW_HIRE_EDUCATION', () => {
    it('returns 403 and 0 writes when caller lacks HR permission', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-reg', userData: { company_code: 'COMP-A', role: 'member', permission_level: 10 } });
      const mockSet = vi.fn();
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ set: mockSet }) }) }) });
      const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e1', duty_assignment_date: '2026-10-01' }));
      expect(res.status).toBe(403);
      expect(mockSet).not.toHaveBeenCalled();
    });

    it('returns 404 and 0 writes when target employee belongs to another company', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-admin', userData: { company_code: 'COMP-A', role: 'admin' } });
      const mockSet = vi.fn();
      mocks.mockDb.collection.mockImplementation((col: string) => {
        if (col === 'Users') return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'OTHER' }) }) }) };
        return { doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ set: mockSet }) }) }) };
      });
      const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e-other', duty_assignment_date: '2026-10-01' }));
      expect(res.status).toBe(404);
      expect(mockSet).not.toHaveBeenCalled();
    });

    it('returns 400 and 0 writes when duty_assignment_date is invalid', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-admin', userData: { company_code: 'COMP-A', role: 'admin' } });
      const mockSet = vi.fn();
      mocks.mockDb.collection.mockImplementation((col: string) => {
        if (col === 'Users') return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP-A' }) }) }) };
        return { doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ set: mockSet }) }) }) };
      });
      const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e1', duty_assignment_date: 'invalid' }));
      expect(res.status).toBe(400);
      expect(mockSet).not.toHaveBeenCalled();
    });

    it('successfully registers new hire education with SCHEDULED status', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-hr', userData: { company_code: 'COMP-A', custom_permissions: { canViewHR: true, canWriteHR: true } } });
      const mockSet = vi.fn().mockResolvedValue(undefined);
      mocks.mockDb.collection.mockImplementation((col: string) => {
        if (col === 'Users') return { doc: vi.fn((docId?: string) => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP-A', ...(docId === 'u-hr' ? { custom_permissions: { canViewHR: true, canWriteHR: true } } : {}) }) }) })) };
        return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }), collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ id: 'doc-new', set: mockSet }) }) }) };
      });
      const res = await POST(postReq('REGISTER_NEW_HIRE_EDUCATION', { employee_id: 'e1', duty_assignment_date: '2026-10-15' }));
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.record.status).toBe('SCHEDULED');
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'SCHEDULED', employee_id: 'e1' }));
    });
  });

  describe('POST REVIEW_CERTIFICATE', () => {
    it('returns 403 and 0 writes when caller lacks HR permission', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-reg', userData: { company_code: 'COMP-A', role: 'member' } });
      const res = await POST(postReq('REVIEW_CERTIFICATE', { record_id: 'c1', decision: 'APPROVE' }));
      expect(res.status).toBe(403);
      expect(mocks.mockDb.runTransaction).not.toHaveBeenCalled();
    });

    it('returns 409 when certificate status is already COMPLETED', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-admin', userData: { company_code: 'COMP-A', role: 'admin' } });
      mocks.mockDb.runTransaction.mockImplementation(async (fn: any) => fn({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ status: 'COMPLETED' }) }), update: vi.fn() }));
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ id: 'c1' }) }) }) });
      const res = await POST(postReq('REVIEW_CERTIFICATE', { record_id: 'c1', decision: 'APPROVE' }));
      expect(res.status).toBe(409);
    });

    it('approves certificate to COMPLETED and cascades to scheduled new hire record', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-master', userData: { company_code: 'COMP-A', role: 'master' } });
      const mockCertDoc = { exists: true, data: () => ({ status: 'PENDING_REVIEW', employee_id: 'emp-t' }) };
      const mockSchedRef = { id: 'sched-1' };
      const mockUpdate = vi.fn();
      const mockCertRef = { id: 'cert-1' };
      mocks.mockDb.runTransaction.mockImplementation(async (fn: any) => {
        return fn({
          get: vi.fn().mockImplementation((target: any) => target === mockCertRef ? Promise.resolve(mockCertDoc) : Promise.resolve({ empty: false, docs: [{ ref: mockSchedRef, data: () => ({}) }] })),
          update: mockUpdate,
        });
      });
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(mockCertRef), where: vi.fn().mockReturnThis() }) }) });
      const res = await POST(postReq('REVIEW_CERTIFICATE', { record_id: 'cert-1', decision: 'APPROVE' }));
      expect(res.status).toBe(200);
      expect(mockUpdate).toHaveBeenCalledWith(mockCertRef, expect.objectContaining({ status: 'COMPLETED', reviewed_by: 'u-master' }));
      expect(mockUpdate).toHaveBeenCalledWith(mockSchedRef, expect.objectContaining({ status: 'COMPLETED', completed_by_certificate_id: 'cert-1' }));
    });

    it('rejects certificate to REJECTED with reason', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-admin', userData: { company_code: 'COMP-A', role: 'admin' } });
      const mockUpdate = vi.fn();
      const mockCertRef = { id: 'cert-r' };
      mocks.mockDb.runTransaction.mockImplementation(async (fn: any) => fn({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ status: 'PENDING_REVIEW' }) }), update: mockUpdate }));
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(mockCertRef) }) }) });
      const res = await POST(postReq('REVIEW_CERTIFICATE', { record_id: 'cert-r', decision: 'REJECT', reason: '직인 누락' }));
      expect(res.status).toBe(200);
      expect(mockUpdate).toHaveBeenCalledWith(mockCertRef, expect.objectContaining({ status: 'REJECTED', reason: '직인 누락' }));
    });

    it('returns 400 and 0 writes when review reason exceeds 200 characters', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-admin', userData: { company_code: 'COMP-A', role: 'admin' } });
      const res = await POST(postReq('REVIEW_CERTIFICATE', { record_id: 'c1', decision: 'REJECT', reason: 'a'.repeat(201) }));
      expect(res.status).toBe(400);
      expect(mocks.mockDb.runTransaction).not.toHaveBeenCalled();
    });
  });

  describe('POST VALIDATE_OCR_CERTIFICATE', () => {
    it('calculates SHA-256 and saves with PENDING_REVIEW', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-emp', userData: { company_code: 'COMP-A' } });
      const testContent = Buffer.from('TEST-RAW-BYTES');
      const expectedSha256 = crypto.createHash('sha256').update(testContent).digest('hex');
      const mockSet = vi.fn().mockResolvedValue(undefined);
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ id: 'ocr-doc', set: mockSet }) }) }) });
      const res = await POST(postReq('VALIDATE_OCR_CERTIFICATE', { fileBase64: testContent.toString('base64') }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.fileHash).toBe(expectedSha256);
      expect(json.status).toBe('PENDING_REVIEW');
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ file_hash: expectedSha256, status: 'PENDING_REVIEW' }));
    });

    it('forces employee_id to caller uid when non-HR user submits with another employee_id', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-emp', userData: { company_code: 'COMP-A', role: 'member', permission_level: 10 } });
      const mockSet = vi.fn().mockResolvedValue(undefined);
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ id: 'ocr-doc', set: mockSet }) }) }) });
      const res = await POST(postReq('VALIDATE_OCR_CERTIFICATE', { fileBase64: 'dGVzdA==', employee_id: 'victim-emp' }));
      expect(res.status).toBe(200);
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ employee_id: 'u-emp' }));
    });

    it('returns 404 and 0 writes when HR submits certificate for other company employee', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-hr', userData: { company_code: 'COMP-A', role: 'admin' } });
      const mockSet = vi.fn();
      mocks.mockDb.collection.mockImplementation((col: string) => {
        if (col === 'Users') return { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: 'OTHER' }) }) }) };
        return { doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ set: mockSet }) }) }) };
      });
      const res = await POST(postReq('VALIDATE_OCR_CERTIFICATE', { fileBase64: 'dGVzdA==', employee_id: 'other-emp' }));
      expect(res.status).toBe(404);
      expect(mockSet).not.toHaveBeenCalled();
    });
  });
});
