import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getGeminiKeys: vi.fn(),
  generateContent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
  get adminDb() { return mocks.getAdminDb(); },
}));
vi.mock('@/lib/geminiKeys', () => ({ getGeminiKeys: mocks.getGeminiKeys }));
vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: class {
    getGenerativeModel() {
      return { generateContent: mocks.generateContent };
    }
  },
}));

// 품질 API 는 생산 쓰기 권한이 필요하다(qmsDenied) — 이 파일은 토큰 차감 동작 검증이라 권한 있는 사용자로 둔다(거부는 qms/attachments/extend/route.perm.test.ts)
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  checkViewPermission: vi.fn(async () => true),
  checkWritePermission: vi.fn(async () => true),
}));

import { POST as qmsExtendPOST } from '@/app/api/qms/attachments/extend/route';
import { POST as hrRecruitingPOST } from '@/app/api/hr/recruiting/route';
import { POST as summarizePOST } from '@/app/api/summarize/route';
import { POST as auditSubscribePOST } from '@/app/api/settings/audit-logs/subscribe/route';

const makePost = (url: string, body?: any) => new NextRequest(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
});

describe('tokenConsumers (C7, C8, C9, C11)', () => {
  let db: MockFirestore;
  const cc = 'COMP_TEST';

  beforeEach(() => {
    vi.clearAllMocks();
    db = createMockFirestore();
    mocks.getAdminDb.mockReturnValue(db);
    mocks.getGeminiKeys.mockResolvedValue(['mock-key']);
    mocks.generateContent.mockResolvedValue({ response: { text: () => '요약 결과입니다.' } });
  });

  describe('C7: QMS 첨부파일 보관연장', () => {
    it('잔액 부족 시 402 및 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: cc } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 50, qms_attachment_extension_credits: 0 });
      db._setDoc(`Companies/${cc}/qms_inspection_results/insp-1`, { created_at: '2020-01-01' });
      const res = await qmsExtendPOST(makePost('http://localhost/api/qms/attachments/extend', { ids: ['insp-1'], idempotency_key: '11111111-2222-4333-8444-555555555551' }));
      expect(res.status).toBe(402);
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(50);
      expect(comp.qms_attachment_extension_credits).toBe(0);
      expect(db._queryDocs(`Companies/${cc}/CoinTransactions`, [])).toHaveLength(0);
    });

    it('성공 시 크레딧 증가 및 원장 QMS_ATTACHMENT_EXTENSION 기록', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: cc } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 200, qms_attachment_extension_credits: 0 });
      db._setDoc(`Companies/${cc}/qms_inspection_results/insp-1`, { created_at: '2020-01-01' });

      const res = await qmsExtendPOST(makePost('http://localhost/api/qms/attachments/extend', { ids: ['insp-1'], idempotency_key: '11111111-2222-4333-8444-555555555552' }));
      expect(res.status).toBe(200);
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(100);
      expect(comp.qms_attachment_extension_credits).toBeDefined();
      const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
      expect(txs).toHaveLength(1);
      expect(txs[0].data().type).toBe('QMS_ATTACHMENT_EXTENSION');
      expect(txs[0].data().amount).toBe(-100);
    });
  });

  describe('C8: 채용 AI (hr/recruiting DEDUCT_AI_COIN)', () => {
    it('잔액 부족 시 402 및 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: cc } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 50 });

      const res = await hrRecruitingPOST(makePost('http://localhost/api/hr/recruiting', { action: 'DEDUCT_AI_COIN', payload: {} }));
      expect(res.status).toBe(402);
      expect((await res.json()).error).toBe('Not enough AI coins');
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(50);
      expect(db._queryDocs(`Companies/${cc}/CoinTransactions`, [])).toHaveLength(0);
    });

    it('성공 시 원장 RECRUITING_AI 기록', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: cc, uid: 'hr_mgr' } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 300 });

      const res = await hrRecruitingPOST(makePost('http://localhost/api/hr/recruiting', { action: 'DEDUCT_AI_COIN', payload: {} }));
      expect(res.status).toBe(200);
      expect((await res.json()).deducted).toBe(100);
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(200);
      const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
      expect(txs).toHaveLength(1);
      expect(txs[0].data().type).toBe('RECRUITING_AI');
      expect(txs[0].data().amount).toBe(-100);
    });
  });

  describe('C9: AI 요약 (summarize)', () => {
    it('사전 검사 잔액 부족(< 10) 시 402 및 Gemini 미호출', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: cc } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 5 });

      const res = await summarizePOST(makePost('http://localhost/api/summarize', { contents: ['내용'] }));
      expect(res.status).toBe(402);
      expect(mocks.generateContent).not.toHaveBeenCalled();
    });

    it('차감 실패해도 요약 성공 시 200 응답 (무료 사용 폴백)', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: cc } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 10 });
      // summarize 성공 후 consumeTokens가 실패하도록 모의
      const origRunTx = db.runTransaction.bind(db); db.runTransaction = vi.fn().mockImplementationOnce(origRunTx).mockRejectedValueOnce(new Error('Transaction lock error'));

      const res = await summarizePOST(makePost('http://localhost/api/summarize', { contents: ['내용'] }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.summary).toBe('요약 결과입니다.');
    });

    it('정상 요약 및 차감 시 AI_SUMMARY 원장 기록', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u_sum', userData: { company_code: cc } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 50 });

      const res = await summarizePOST(makePost('http://localhost/api/summarize', { contents: ['회의 내용'] }));
      expect(res.status).toBe(200);
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(40);
      const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
      expect(txs).toHaveLength(1);
      expect(txs[0].data().type).toBe('AI_SUMMARY');
      expect(txs[0].data().amount).toBe(-10);
    });
  });

  describe('C11: 감사로그 구독 (settings/audit-logs/subscribe)', () => {
    it('ai_coins 필드가 없거나 0이어도 ai_token_balance로 정상 구독 성공', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'm1', userData: { company_code: cc, role: 'master' } });
      db._setDoc(`Companies/${cc}`, { ai_coins: 0, ai_token_balance: 500 });

      const res = await auditSubscribePOST(makePost('http://localhost/api/settings/audit-logs/subscribe'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.deducted).toBe(100);
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(400);
      expect(comp.audit_logs_expiry).toBeDefined();
      const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
      expect(txs).toHaveLength(1);
      expect(txs[0].data().type).toBe('AUDIT_LOG_SUBSCRIPTION');
      expect(txs[0].data().amount).toBe(-100);
    });

    it('잔액 부족 시 400 거부 및 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'm1', userData: { company_code: cc, role: 'master' } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 30 });

      const res = await auditSubscribePOST(makePost('http://localhost/api/settings/audit-logs/subscribe'));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('AI 코인이 부족합니다');
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(30);
      expect(comp.audit_logs_expiry).toBeUndefined();
      expect(db._queryDocs(`Companies/${cc}/CoinTransactions`, [])).toHaveLength(0);
    });

    it('설정 비용이 양의 정수가 아니면 400 INVALID_SUBSCRIPTION_COST 및 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'm1', userData: { company_code: cc, role: 'master' } });
      db._setDoc(`Companies/${cc}`, { ai_token_balance: 500 });
      db._setDoc('SystemSettings/PricingConfig', { auditLogSubscriptionCost: 99.5 });

      const res = await auditSubscribePOST(makePost('http://localhost/api/settings/audit-logs/subscribe'));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_SUBSCRIPTION_COST');
      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(500);
      expect(comp.audit_logs_expiry).toBeUndefined();
      expect(db._queryDocs(`Companies/${cc}/CoinTransactions`, [])).toHaveLength(0);
    });
  });
});
