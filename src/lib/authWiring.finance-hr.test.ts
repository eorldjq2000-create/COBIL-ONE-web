import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';

const {
  mockVerifyUser,
  mockBatchCommit,
  mockBatchSet,
  mockBatchUpdate,
  mockDocSet,
  mockDocUpdate,
  mockTargetDocGet,
  mockDbInstance,
  mockTargetRef,
} = vi.hoisted(() => {
  const mockBatchCommit = vi.fn().mockResolvedValue(undefined);
  const mockBatchSet = vi.fn();
  const mockBatchUpdate = vi.fn();
  const mockDocSet = vi.fn().mockResolvedValue(undefined);
  const mockDocUpdate = vi.fn().mockResolvedValue(undefined);
  const mockTargetDocGet = vi.fn().mockResolvedValue({ exists: false, data: () => ({}) });
  const mockVerifyUser = vi.fn();
  const mockBatch = { set: mockBatchSet, update: mockBatchUpdate, commit: mockBatchCommit, delete: vi.fn() };
  const mockTargetRef: any = { id: 'target_user_uid', path: 'Users/target_user_uid', get: mockTargetDocGet, update: mockDocUpdate };
  const mockDocRef = { id: 'generated_doc_id', set: mockDocSet, update: mockDocUpdate, get: mockTargetDocGet, ref: mockTargetRef };

  const mockDbInstance = {
    batch: vi.fn().mockReturnValue(mockBatch),
    collection: vi.fn().mockImplementation((colName: string) => ({
      doc: vi.fn().mockImplementation((docId?: string) => {
        if (docId === 'target_user_uid' || colName === 'Users') {
          return { id: docId || 'user_doc_id', get: mockTargetDocGet, set: mockDocSet, update: mockDocUpdate, ref: mockTargetRef };
        }
        return {
          id: docId || 'mock_doc_id',
          collection: vi.fn().mockReturnThis(),
          doc: vi.fn().mockReturnValue(mockDocRef),
          set: mockDocSet,
          update: mockDocUpdate,
          get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
        };
      }),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [], empty: true }),
      add: vi.fn().mockResolvedValue({ id: 'added_doc_id' }),
    })),
    runTransaction: vi.fn().mockImplementation(async (cb: any) => cb({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }), set: mockDocSet, update: mockDocUpdate })),
  };

  return { mockVerifyUser, mockBatchCommit, mockBatchSet, mockBatchUpdate, mockDocSet, mockDocUpdate, mockTargetDocGet, mockDbInstance, mockTargetRef };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDbInstance, adminDb: mockDbInstance }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mockDbInstance, db: mockDbInstance }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn().mockResolvedValue({ logId: 'worm_1', wormHash: 'hash_1' }) }));

import { POST as quickExpensePOST } from '@/app/api/finance/quick-expense/route';
import { POST as staffPOST } from '@/app/api/hr/staff/route';

describe('SEC-AUTH-4: Finance & HR Auth Wiring Assertions', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  describe('Static file inspection: verifyFirebaseIdToken 제거 및 verifyUser 적용', () => {
    const targetRoutes = [
      'src/app/api/finance/cards/manual/route.ts',
      'src/app/api/finance/journal/ocr/route.ts',
      'src/app/api/finance/journal/receipt-proxy/route.ts',
      'src/app/api/finance/quick-expense/route.ts',
      'src/app/api/finance/route.ts',
      'src/app/api/finance/tax/ocr/route.ts',
      'src/app/api/hr/recruiting/download-sar/route.ts',
      'src/app/api/hr/route.ts',
      'src/app/api/hr/staff/route.ts',
    ];
    const skippedRoutes: string[] = []; // 판단이 필요하여 남긴 라우트 목록 (0건)

    it('9개 라우트 모두 verify-firebase-token import가 0건이어야 한다', () => {
      for (const relPath of targetRoutes) {
        if (skippedRoutes.includes(relPath)) continue;
        const fullPath = path.resolve(process.cwd(), relPath);
        expect(fs.existsSync(fullPath), `${relPath} 파일이 존재해야 합니다`).toBe(true);
        const content = fs.readFileSync(fullPath, 'utf-8');
        expect(content, `${relPath}에 verify-firebase-token이 남아있지 않아야 합니다`).not.toContain('verify-firebase-token');
      }
    });

    it('9개 라우트 모두 verifyUser를 호출하여 인증을 수행해야 한다', () => {
      for (const relPath of targetRoutes) {
        if (skippedRoutes.includes(relPath)) continue;
        const fullPath = path.resolve(process.cwd(), relPath);
        const content = fs.readFileSync(fullPath, 'utf-8');
        expect(content, `${relPath}에 verifyUser 사용이 포함되어야 합니다`).toContain('verifyUser');
      }
    });
  });

  describe('Runtime blocked account guard: 403 반환 및 Firestore 쓰기 0회', () => {
    const blockedAuth = { error: 'ACCOUNT_BLOCKED', status: 403 };

    it('finance/quick-expense: 차단 사용자 요청 시 403 반환 및 쓰기 0회', async () => {
      mockVerifyUser.mockResolvedValue(blockedAuth);
      const req = new NextRequest('http://localhost/api/finance/quick-expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 10000, memo: '식대' }),
      });
      const res = await quickExpensePOST(req);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('ACCOUNT_BLOCKED');
      expect(mockBatchCommit).not.toHaveBeenCalled();
      expect(mockBatchSet).not.toHaveBeenCalled();
      expect(mockDocSet).not.toHaveBeenCalled();
    });

    it('hr/staff: 차단 사용자 요청 시 403 반환 및 쓰기 0회', async () => {
      mockVerifyUser.mockResolvedValue(blockedAuth);
      const req = new NextRequest('http://localhost/api/hr/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUid: 'target_user_uid', updates: { rank: '대리' } }),
      });
      const res = await staffPOST(req);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('ACCOUNT_BLOCKED');
      expect(mockBatchCommit).not.toHaveBeenCalled();
      expect(mockBatchUpdate).not.toHaveBeenCalled();
      expect(mockDocSet).not.toHaveBeenCalled();
      expect(mockDocUpdate).not.toHaveBeenCalled();
    });
  });

  describe('Runtime authorized user: 정상 사용자 성공 응답 및 정상 쓰기 수행', () => {
    it('finance/quick-expense: 정상 사용자 요청 시 200 반환 및 정상 등록', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'user_active_1',
        userData: { company_code: 'COMP_TEST', name: '홍길동', user_name: '홍길동' },
        status: 200,
      });
      const req = new NextRequest('http://localhost/api/finance/quick-expense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
          amount: 25000,
          memo: '교통비',
          receipt_url: 'https://assets.cobil.kr/uploads/COMP_TEST/receipt.png',
        }),
      });
      const res = await quickExpensePOST(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(mockDbInstance.runTransaction).toHaveBeenCalled();
    });

    it('hr/staff: 정상 관리자 요청 시 200 반환 및 업데이트 완료', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'admin_active_1',
        userData: { company_code: 'COMP_TEST', role: 'admin' },
        status: 200,
      });
      mockTargetDocGet.mockResolvedValue({
        exists: true,
        data: () => ({ company_code: 'COMP_TEST', rank: '사원', work_type: '정규직', dept_ids: [], custom_permissions: {} }),
        ref: mockTargetRef,
      });
      const req = new NextRequest('http://localhost/api/hr/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUid: 'target_user_uid', updates: { rank: '대리' } }),
      });
      const res = await staffPOST(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(mockBatchCommit).toHaveBeenCalled();
    });
  });
});
