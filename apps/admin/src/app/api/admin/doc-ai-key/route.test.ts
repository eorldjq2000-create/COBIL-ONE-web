import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';
import { keyFingerprint } from '@/lib/docAiConfigPolicy';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));

const mockDocRefGet = vi.fn(), mockDocRefUpdate = vi.fn();
const mockTxGet = vi.fn(), mockTxSet = vi.fn();
const mockRunTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb({ get: mockTxGet, set: mockTxSet }));
const mockCountGet = vi.fn();
const mockWhere = vi.fn(() => ({ count: () => ({ get: mockCountGet }) }));
const mockCollectionGroup = vi.fn(() => ({ where: mockWhere }));
const mockDocRef = { get: mockDocRefGet, update: mockDocRefUpdate };

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({ doc: vi.fn(() => mockDocRef) })),
    runTransaction: (...args: any[]) => (mockRunTransaction as any)(...args),
    collectionGroup: (...args: any[]) => (mockCollectionGroup as any)(...args),
  },
}));

const superSession = { uid: 'super_1', email: 'super@cobil.kr', superAdmin: true };
const regularSession = { uid: 'admin_1', email: 'admin@cobil.kr', superAdmin: false };
const testKeyNew = 'test-value-doc-ai-key-1234';
const testKeyOld = 'test-value-doc-ai-key-0000';
const testKeyPrev = 'test-value-doc-ai-key-prev';

function createReq(body: any) {
  return new NextRequest('http://localhost:3000/api/admin/doc-ai-key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('doc-ai-key route', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(superSession as any);
  });

  it('인증 실패 시 401', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res.status).toBe(401);
  });

  it('일반 관리자 403 및 트랜잭션/collectionGroup 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce(regularSession as any);
    const res = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res.status).toBe(403);
    expect(mockRunTransaction).not.toHaveBeenCalled();
    expect(mockCollectionGroup).not.toHaveBeenCalled();
  });

  it('본문 변형 8종 400 및 쓰기 0회', async () => {
    const bodies = [
      { action: 'set' }, { action: 'set', key: testKeyNew, x: 1 },
      { action: 'discard_prev', key: testKeyNew }, { action: 'drop' },
      { action: 'set', key: 12345 }, [], {}, '{invalid json',
    ];
    for (const b of bodies) {
      const res = await POST(createReq(b));
      expect(res.status).toBe(400);
      expect(mockTxSet).not.toHaveBeenCalled();
      expect(mockDocRefUpdate).not.toHaveBeenCalled();
    }
  });

  it('key 변형 7종 INVALID_DOC_AI_KEY (400)', async () => {
    const keys = [
      'a'.repeat(19), 'a'.repeat(257), 'a'.repeat(10) + ' ' + 'a'.repeat(9),
      ' ' + testKeyNew, 'a'.repeat(10) + '\t' + 'a'.repeat(9),
      'a'.repeat(10) + '\n' + 'a'.repeat(9), 'a'.repeat(10) + '\u200B' + 'a'.repeat(9),
    ];
    for (const k of keys) {
      const res = await POST(createReq({ action: 'set', key: k }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_DOC_AI_KEY');
      expect(mockTxSet).not.toHaveBeenCalled();
    }
  });

  it('set: 현재 없음 -> tx.set 은 {doc_ai_gemini_key: 새키}, has_prev:false', async () => {
    mockTxGet.mockResolvedValueOnce({ exists: false, data: () => ({}) });
    const res = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ success: true, changed: true, has_prev: false });
    expect(mockTxSet).toHaveBeenCalledWith(mockDocRef, { doc_ai_gemini_key: testKeyNew }, { merge: true });
    expect(mockDocRefGet).not.toHaveBeenCalled();
    expect(JSON.stringify(data)).not.toContain(testKeyNew);
  });

  it('set: 현재 있음 + prev 없음 -> doc_ai_gemini_key_prev 로 이동 및 감사', async () => {
    mockTxGet.mockResolvedValueOnce({ exists: true, data: () => ({ doc_ai_gemini_key: testKeyOld }) });
    const res = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, changed: true, has_prev: true });
    expect(mockTxSet).toHaveBeenCalledWith(
      mockDocRef,
      { doc_ai_gemini_key: testKeyNew, doc_ai_gemini_key_prev: testKeyOld },
      { merge: true }
    );
    expect(logAuditEvent).toHaveBeenCalledWith('DOC_AI_KEY_ROTATED', superSession, { changed: true, hadPrev: true });
    const auditArgStr = JSON.stringify(vi.mocked(logAuditEvent).mock.calls[0]);
    expect(auditArgStr).not.toContain(testKeyNew);
    expect(auditArgStr).not.toContain(testKeyOld);
  });

  it('set: 현재·prev 둘 다 있음 + 새 키 다름 -> 409 PREVIOUS_KEY_STILL_IN_USE', async () => {
    mockTxGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ doc_ai_gemini_key: testKeyOld, doc_ai_gemini_key_prev: testKeyPrev }),
    });
    const res = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('PREVIOUS_KEY_STILL_IN_USE');
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('set: 같은 키 -> 200 changed:false, 쓰기 0', async () => {
    mockTxGet.mockResolvedValueOnce({ exists: true, data: () => ({ doc_ai_gemini_key: testKeyNew }) });
    const res = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, changed: false });
    expect(mockTxSet).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('discard_prev: prev 없음 -> discarded:false, collectionGroup 0, update 0', async () => {
    mockDocRefGet.mockResolvedValueOnce({ exists: true, data: () => ({ doc_ai_gemini_key: testKeyNew }) });
    const res = await POST(createReq({ action: 'discard_prev' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, discarded: false });
    expect(mockCollectionGroup).not.toHaveBeenCalled();
    expect(mockDocRefUpdate).not.toHaveBeenCalled();
  });

  it('discard_prev: prev 있음 + count 0 -> KnowledgeStore key_fp 조회 후 update & 감사', async () => {
    mockDocRefGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ doc_ai_gemini_key: testKeyNew, doc_ai_gemini_key_prev: testKeyPrev }),
    });
    mockCountGet.mockResolvedValueOnce({ data: () => ({ count: 0 }) });
    const res = await POST(createReq({ action: 'discard_prev' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, discarded: true });
    expect(mockCollectionGroup).toHaveBeenCalledWith('KnowledgeStore');
    expect(mockWhere).toHaveBeenCalledWith('key_fp', '==', keyFingerprint(testKeyPrev));
    expect(mockDocRefUpdate).toHaveBeenCalledWith(expect.objectContaining({ doc_ai_gemini_key_prev: expect.anything() }));
    expect(logAuditEvent).toHaveBeenCalledWith('DOC_AI_PREV_KEY_DISCARDED', superSession, {});
  });

  it('discard_prev: prev 있음 + count 1 -> 409 PREVIOUS_KEY_IN_USE, update 0', async () => {
    mockDocRefGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ doc_ai_gemini_key: testKeyNew, doc_ai_gemini_key_prev: testKeyPrev }),
    });
    mockCountGet.mockResolvedValueOnce({ data: () => ({ count: 1 }) });
    const res = await POST(createReq({ action: 'discard_prev' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('PREVIOUS_KEY_IN_USE');
    expect(mockDocRefUpdate).not.toHaveBeenCalled();
  });

  it('11번째 호출 -> 429 RATE_LIMIT_EXCEEDED', async () => {
    mockTxGet.mockResolvedValue({ exists: false, data: () => ({}) });
    for (let i = 0; i < 10; i++) {
      expect((await POST(createReq({ action: 'set', key: testKeyNew }))).status).toBe(200);
    }
    const res11 = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res11.status).toBe(429);
    expect((await res11.json()).error).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('예외 발생 시 원문 미노출 및 DOC_AI_KEY_FAILED 반환', async () => {
    mockTxGet.mockRejectedValueOnce(new Error('Internal Firestore Secret Exception'));
    const res = await POST(createReq({ action: 'set', key: testKeyNew }));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('DOC_AI_KEY_FAILED');
    expect(JSON.stringify(body)).not.toContain('Internal Firestore Secret Exception');
  });
});
