import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { GET, POST } from './route';

describe('/api/hr/education', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const req = new NextRequest('http://localhost:3000/api/hr/education');
      const res = await GET(req);
      expect(res.status).toBe(401);
    });

    it('returns education records and stats for authenticated user', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-A' },
      });

      const mockDocs = [
        {
          id: 'rec-1',
          data: () => ({
            type: 'OCR_CERTIFICATE',
            status: 'PENDING_REVIEW',
            file_hash: 'hash1',
          }),
        },
        {
          id: 'rec-2',
          data: () => ({
            type: 'NEW_HIRE_EDUCATION',
            status: 'COMPLETED',
          }),
        },
      ];

      const mockGet = vi.fn().mockResolvedValue({ docs: mockDocs });
      const mockLimit = vi.fn().mockReturnValue({ get: mockGet });
      const mockOrderBy = vi.fn().mockReturnValue({ limit: mockLimit });
      const mockCol = { orderBy: mockOrderBy, limit: mockLimit, get: mockGet };
      const mockDoc = { collection: vi.fn().mockReturnValue(mockCol) };
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue(mockDoc) });

      const req = new NextRequest('http://localhost:3000/api/hr/education');
      const res = await GET(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.records).toHaveLength(2);
      expect(json.stats.pendingReviewCount).toBe(1);
      expect(json.stats.completedCount).toBe(1);
    });
  });

  describe('POST', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const req = new NextRequest('http://localhost:3000/api/hr/education', {
        method: 'POST',
        body: JSON.stringify({ action: 'VALIDATE_OCR_CERTIFICATE', payload: {} }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
    });

    it('calculates the exact SHA-256 of the input bytes and saves with PENDING_REVIEW status', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-hr-1',
        userData: { company_code: 'COMP-A' },
      });

      // 테스트용 가상 바이너리 데이터
      const testContent = Buffer.from('TEST-CERTIFICATE-PDF-RAW-BYTES-2026');
      const expectedSha256 = crypto.createHash('sha256').update(testContent).digest('hex');

      const mockSet = vi.fn().mockResolvedValue(undefined);
      const mockDocRef = { id: 'edu-doc-1', set: mockSet };
      const mockCol = { doc: vi.fn().mockReturnValue(mockDocRef) };
      const mockDoc = { collection: vi.fn().mockReturnValue(mockCol) };
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue(mockDoc) });

      const req = new NextRequest('http://localhost:3000/api/hr/education', {
        method: 'POST',
        body: JSON.stringify({
          action: 'VALIDATE_OCR_CERTIFICATE',
          payload: {
            ocrParsedData: {
              completion_date: '2026-09-25',
              course_name: '채용 시 안전보건교육',
              student_name: '홍길동',
            },
            fileBase64: testContent.toString('base64'),
          },
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      // 수료증 해시가 입력 바이트의 실제 SHA-256인지 단언
      expect(json.fileHash).toBe(expectedSha256);
      // 상태가 PENDING_REVIEW인지 단언 (자동 판독으로 꾸미지 않음)
      expect(json.status).toBe('PENDING_REVIEW');

      // Firestore 저장 호출 단언
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          file_hash: expectedSha256,
          status: 'PENDING_REVIEW',
          action: 'VALIDATE_OCR_CERTIFICATE',
          created_by: 'user-hr-1',
        })
      );
    });

    it('registers new hire education record with SCHEDULED status', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-hr-1',
        userData: { company_code: 'COMP-A' },
      });

      const mockSet = vi.fn().mockResolvedValue(undefined);
      const mockDocRef = { id: 'edu-doc-2', set: mockSet };
      const mockCol = { doc: vi.fn().mockReturnValue(mockDocRef) };
      const mockDoc = { collection: vi.fn().mockReturnValue(mockCol) };
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue(mockDoc) });

      const req = new NextRequest('http://localhost:3000/api/hr/education', {
        method: 'POST',
        body: JSON.stringify({
          action: 'REGISTER_NEW_HIRE_EDUCATION',
          payload: {
            employee_id: 'emp-101',
            duty_assignment_date: '2026-10-01',
          },
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.record.employee_id).toBe('emp-101');
      expect(json.record.status).toBe('SCHEDULED');
      expect(mockSet).toHaveBeenCalled();
    });
  });
});
