import { describe, it, expect, vi, beforeEach } from 'vitest';

process.env.FIREBASE_PRIVATE_KEY = 'mock-key';
process.env.FIREBASE_CLIENT_EMAIL = 'mock@test.com';
process.env.FIREBASE_PROJECT_ID = 'test-project';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
}));

import { POST } from './route';
import { NextRequest } from 'next/server';
import * as apiAuth from '@/lib/api-auth';
import * as firebaseAdmin from '@/lib/firebase-admin';
import * as moduleEntitlementModule from '@/lib/moduleEntitlement';
import { approvalService } from '@/services/approval.service';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

vi.mock('@/services/approval.service', () => ({
  approvalService: {
    createRequest: vi.fn(),
  },
}));

describe('API /api/trade/purchase-requests/[id]/submit route tests', () => {
  const company_code = 'CORP_SUBMIT';
  const uid = 'user_me';
  const otherUid = 'user_other';
  let mockDocUpdate: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDocUpdate = vi.fn();
  });

  const setupTestEnv = (targetDoc: any) => {
    const rawTx = {
      get: vi.fn().mockImplementation(async () => ({ exists: targetDoc !== null, data: () => targetDoc })),
      update: vi.fn().mockImplementation((_ref, data) => { Object.assign(targetDoc, data); }),
      set: vi.fn(),
    };
    const docRef = {
      get: vi.fn().mockImplementation(async () => ({ exists: targetDoc !== null, data: () => targetDoc })),
      update: mockDocUpdate,
    };
    const mockDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue(docRef),
          }),
        }),
      }),
      runTransaction: vi.fn().mockImplementation(async (cb: any) => cb(createStrictTx(rawTx))),
    };
    vi.spyOn(firebaseAdmin, 'getAdminDb').mockReturnValue(mockDb as any);
    return { rawTx, docRef };
  };

  it('타인 DRAFT 상신 시도 시 403 거절 및 쓰기 0', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid,
      userData: { company_code, role: 'staff' },
    } as any);
    const doc = { id: 'PR_1', created_by: otherUid, status: 'DRAFT', submit_seq: 0 };
    const { rawTx } = setupTestEnv(doc);

    const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_1/submit', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ id: 'PR_1' }) });
    expect(res.status).toBe(403);
    expect(mockDocUpdate).not.toHaveBeenCalled();
    expect(rawTx.update).not.toHaveBeenCalled();
    expect(approvalService.createRequest).not.toHaveBeenCalled();
  });

  it('전자결재 모듈 미구독 시 409 APPROVAL_MODULE_REQUIRED 거절 및 쓰기 0', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid,
      userData: { company_code, role: 'staff' },
    } as any);
    vi.spyOn(moduleEntitlementModule, 'checkModuleEntitlement').mockResolvedValue({ allowed: false });
    const doc = { id: 'PR_2', created_by: uid, status: 'DRAFT', submit_seq: 0 };
    const { rawTx } = setupTestEnv(doc);

    const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_2/submit', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ id: 'PR_2' }) });
    const json = await res.json();
    expect(res.status).toBe(409);
    expect(json.error).toBe('APPROVAL_MODULE_REQUIRED');
    expect(mockDocUpdate).not.toHaveBeenCalled();
    expect(rawTx.update).not.toHaveBeenCalled();
    expect(approvalService.createRequest).not.toHaveBeenCalled();
  });

  it('상신 도중 결재 생성 실패 시 DRAFT로 남고 submit_seq만 증가', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid,
      userData: { company_code, role: 'staff' },
    } as any);
    vi.spyOn(moduleEntitlementModule, 'checkModuleEntitlement').mockResolvedValue({ allowed: true });
    vi.mocked(approvalService.createRequest).mockRejectedValue(new Error('결재 서비스 일시 장애'));

    const doc = {
      id: 'PR_3',
      created_by: uid,
      status: 'DRAFT',
      submit_seq: 0,
      title: '구매요청3',
      items: [{ item_id: 'i1', item_name: '부품', quantity: 1, est_price: 1000 }],
    };
    setupTestEnv(doc);

    const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_3/submit', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ id: 'PR_3' }) });
    expect(res.status).toBe(500);
    expect(doc.submit_seq).toBe(1);
    expect(doc.status).toBe('DRAFT');
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('결재선 검증 실패(서비스가 거절) 시 DRAFT 유지', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid,
      userData: { company_code, role: 'staff' },
    } as any);
    vi.spyOn(moduleEntitlementModule, 'checkModuleEntitlement').mockResolvedValue({ allowed: true });
    vi.mocked(approvalService.createRequest).mockRejectedValue(new Error('INVALID_APPROVAL_LINE'));

    const doc = { id: 'PR_4', created_by: uid, status: 'DRAFT', submit_seq: 1 };
    setupTestEnv(doc);

    const req = new NextRequest('http://localhost/api/trade/purchase-requests/PR_4/submit', {
      method: 'POST',
      body: JSON.stringify({ approval_line: ['foreign_uid'] }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'PR_4' }) });
    expect(res.status).toBe(500);
    expect(doc.status).toBe('DRAFT');
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('상신 2회 호출 시 같은 approval_id 반환 및 결재 문서 중복 생성 차단', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue({
      status: 200,
      uid,
      userData: { company_code, role: 'staff' },
    } as any);
    vi.spyOn(moduleEntitlementModule, 'checkModuleEntitlement').mockResolvedValue({ allowed: true });
    vi.mocked(approvalService.createRequest).mockResolvedValue({ id: 'APP_DOC_999' } as any);

    const doc = {
      id: 'PR_5',
      created_by: uid,
      status: 'DRAFT',
      submit_seq: 0,
      title: '구매요청5',
      items: [{ item_id: 'i1', item_name: '부품', quantity: 2, est_price: 5000 }],
    };
    setupTestEnv(doc);

    // 1차 상신
    const req1 = new NextRequest('http://localhost/api/trade/purchase-requests/PR_5/submit', { method: 'POST' });
    const res1 = await POST(req1, { params: Promise.resolve({ id: 'PR_5' }) });
    const json1 = await res1.json();
    expect(res1.status).toBe(200);
    expect(json1.approval_id).toBe('APP_DOC_999');
    expect(mockDocUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING_APPROVAL', approval_id: 'APP_DOC_999' })
    );

    // 1차 상신 결과 반영된 문서 상태로 변경
    doc.status = 'PENDING_APPROVAL';
    (doc as any).approval_id = 'APP_DOC_999';

    // 2차 상신 호출 (재시도)
    const req2 = new NextRequest('http://localhost/api/trade/purchase-requests/PR_5/submit', { method: 'POST' });
    const res2 = await POST(req2, { params: Promise.resolve({ id: 'PR_5' }) });
    const json2 = await res2.json();
    expect(res2.status).toBe(200);
    expect(json2.approval_id).toBe('APP_DOC_999');
    expect(approvalService.createRequest).toHaveBeenCalledTimes(1);
  });
});
