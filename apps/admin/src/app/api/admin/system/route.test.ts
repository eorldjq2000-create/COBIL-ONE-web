import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockDocGet = vi.fn();
const mockDocSet = vi.fn().mockResolvedValue({});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockDocGet,
        set: mockDocSet,
      })),
    })),
  },
}));

describe('Admin System Config API (/api/admin/system)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  describe('GET /api/admin/system', () => {
    const createReq = () => new NextRequest('http://localhost:3000/api/admin/system');

    it('1. 인증 헤더 없이도 누구나 시스템 점검 모드 상태를 조회할 수 있다 (공개)', async () => {
      mockDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ is_active: true }),
      });

      const res = await GET(createReq());
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.isMaintenanceMode).toBe(true);
      expect(verifyAdmin).not.toHaveBeenCalled();
    });

    it('2. 점검 설정 문서가 없는 경우 기본값 false를 반환한다', async () => {
      mockDocGet.mockResolvedValue({ exists: false });

      const res = await GET(createReq());
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.isMaintenanceMode).toBe(false);
    });
  });

  describe('POST /api/admin/system', () => {
    const createReq = (body: any) =>
      new NextRequest('http://localhost:3000/api/admin/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    it('3. 비관리자/차단 관리자 접근 시 거부(401/403) 및 설정 저장 0회', async () => {
      vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: Admin access required'));

      const res = await POST(createReq({ isMaintenanceMode: true }));
      expect(res.status).toBe(403);
      expect(mockDocSet).not.toHaveBeenCalled();
    });

    it('BUG: 시스템 설정 변경(POST) 시 일반 관리자(superAdmin: false) 차단 검사 누락 (403 미반환)', async () => {
      vi.mocked(verifyAdmin).mockResolvedValue({
        uid: 'normal_admin_uid',
        email: 'normal@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
        superAdmin: false, // 일반 관리자
      });

      const res = await POST(createReq({ isMaintenanceMode: true }));
      expect(res.status).toBe(403);
      expect(mockDocSet).not.toHaveBeenCalled();
    });

    it('4. 최고관리자의 정상 점검 모드 변경 요청 시 200 반환 및 DB 갱신', async () => {
      const res = await POST(createReq({ isMaintenanceMode: true }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.isMaintenanceMode).toBe(true);
      expect(mockDocSet).toHaveBeenCalledWith(
        expect.objectContaining({ is_active: true }),
        { merge: true }
      );
    });

    it('5. Firestore 저장 실패 시 500 에러 반환', async () => {
      mockDocSet.mockRejectedValue(new Error('Write failure'));

      const res = await POST(createReq({ isMaintenanceMode: false }));
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error).toBe('Failed to update config');
    });
  });
});
