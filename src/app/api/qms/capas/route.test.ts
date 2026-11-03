import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  qmsDenied: vi.fn(),
  generateDocNumber: vi.fn(),
  docSet: vi.fn(),
  txGet: vi.fn(),
  txUpdate: vi.fn(),
  runTransaction: vi.fn(),
  capasGet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          orderBy: vi.fn(() => ({ limit: vi.fn(() => ({ get: mocks.capasGet })) })),
          doc: vi.fn((id?: string) => ({ id: id || 'capa-doc-id', set: mocks.docSet })),
        })),
      })),
    })),
    runTransaction: mocks.runTransaction,
  })),
}));

import { GET, POST, PATCH } from './route';

describe('/api/qms/capas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-qms-1',
      userData: { uid: 'user-qms-1', role: 'manager', company_code: 'COMP-A', user_name: '품질관리자' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.qmsDenied.mockResolvedValue(null);
    mocks.generateDocNumber.mockResolvedValue('CAPA-202610-0001');
    mocks.docSet.mockResolvedValue(undefined);
    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => cb({
      get: mocks.txGet,
      update: mocks.txUpdate,
    }));
  });

  describe('GET /api/qms/capas', () => {
    it('미인증 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await GET(new NextRequest('http://localhost/api/qms/capas'));
      expect(res.status).toBe(401);
    });

    it('company_code 누락 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { role: 'admin' } });
      const res = await GET(new NextRequest('http://localhost/api/qms/capas'));
      expect(res.status).toBe(401);
    });

    it('QMS 모듈 미구독 시 403 반환', async () => {
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'QMS 미구독' });
      const res = await GET(new NextRequest('http://localhost/api/qms/capas'));
      expect(res.status).toBe(403);
    });

    it('QMS 열람 권한 없을 때 403 반환', async () => {
      mocks.qmsDenied.mockResolvedValue(NextResponse.json({ error: '품질 권한 없음' }, { status: 403 }));
      const res = await GET(new NextRequest('http://localhost/api/qms/capas'));
      expect(res.status).toBe(403);
    });

    it('정상 조회 시 CAPA 목록 반환 (200 OK)', async () => {
      mocks.capasGet.mockResolvedValue({
        docs: [{ id: 'capa-1', data: () => ({ title: '사출 불량 시정조치', stage: 'ISSUED' }) }],
      });
      const res = await GET(new NextRequest('http://localhost/api/qms/capas'));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.capas).toHaveLength(1);
    });
  });

  describe('POST /api/qms/capas', () => {
    it('QMS 쓰기 권한 없을 때 403 반환 및 생성 0건', async () => {
      mocks.qmsDenied.mockResolvedValue(NextResponse.json({ error: '쓰기 권한 없음' }, { status: 403 }));
      const res = await POST(new NextRequest('http://localhost/api/qms/capas', {
        method: 'POST',
        body: JSON.stringify({ title: '신규 CAPA' }),
      }));
      expect(res.status).toBe(403);
      expect(mocks.docSet).not.toHaveBeenCalled();
    });

    it('title 누락 시 400 반환', async () => {
      const res = await POST(new NextRequest('http://localhost/api/qms/capas', {
        method: 'POST',
        body: JSON.stringify({ title: '   ' }),
      }));
      expect(res.status).toBe(400);
      expect(mocks.docSet).not.toHaveBeenCalled();
    });

    it('정상 등록 시 채번 후 문서 생성 (201 Created)', async () => {
      const res = await POST(new NextRequest('http://localhost/api/qms/capas', {
        method: 'POST',
        body: JSON.stringify({ title: '용접부 크랙 시정조치' }),
      }));
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.capa.capa_number).toBe('CAPA-202610-0001');
      expect(mocks.docSet).toHaveBeenCalledWith(expect.objectContaining({ stage: 'ISSUED' }));
    });
  });

  describe('PATCH /api/qms/capas', () => {
    it('capaId 누락 시 400 반환', async () => {
      const res = await PATCH(new NextRequest('http://localhost/api/qms/capas', {
        method: 'PATCH',
        body: JSON.stringify({ nextStage: 'ROOT_CAUSE_ANALYSIS' }),
      }));
      expect(res.status).toBe(400);
    });

    it('존재하지 않는 CAPA 업데이트 시 에러 응답', async () => {
      mocks.txGet.mockResolvedValue({ exists: false });
      const res = await PATCH(new NextRequest('http://localhost/api/qms/capas', {
        method: 'PATCH',
        body: JSON.stringify({ capaId: 'capa-not-found', nextStage: 'ROOT_CAUSE_ANALYSIS' }),
      }));
      expect(res.status).toBe(404); // 없는 문서는 404(이전엔 일반 오류로 500)
    });

    it('정상 상태 전이 및 필드 업데이트 (200 OK)', async () => {
      mocks.txGet.mockResolvedValue({
        exists: true,
        data: () => ({ stage: 'ISSUED', title: '기존 CAPA' }),
      });
      const res = await PATCH(new NextRequest('http://localhost/api/qms/capas', {
        method: 'PATCH',
        body: JSON.stringify({
          capaId: 'capa-1',
          nextStage: 'ROOT_CAUSE_ANALYSIS',
          eightDUpdates: { d4_root_cause_5why: ['원인 1'] },
        }),
      }));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.capa.stage).toBe('ROOT_CAUSE_ANALYSIS');
      expect(mocks.txUpdate).toHaveBeenCalled();
    });
  });
});
