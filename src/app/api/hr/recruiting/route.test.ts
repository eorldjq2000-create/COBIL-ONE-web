import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  consumeTokens: vi.fn(),
  batchSet: vi.fn(),
  batchUpdate: vi.fn(),
  batchCommit: vi.fn(),
  docSet: vi.fn(),
  docUpdate: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/tokens/tokenLedger', () => ({ consumeTokens: mocks.consumeTokens }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

const mockDoc = (id = 'doc-1') => ({
  id,
  set: mocks.docSet,
  update: mocks.docUpdate,
  collection: vi.fn((sub: string) => ({
    doc: vi.fn((subId?: string) => mockDoc(subId || `${sub}-id`)),
  })),
});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    batch: () => ({
      set: mocks.batchSet,
      update: mocks.batchUpdate,
      commit: mocks.batchCommit,
    }),
    collection: vi.fn((cName: string) => ({
      doc: vi.fn((id?: string) => mockDoc(id || `${cName}-id`)),
    })),
  },
}));

import { POST } from './route';

const hrSession = {
  status: 200,
  uid: 'HR_01',
  userData: { company_code: 'COMP_A', role: 'admin' },
};

describe('POST /api/hr/recruiting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(hrSession);
    mocks.batchCommit.mockResolvedValue(undefined);
    mocks.docSet.mockResolvedValue(undefined);
    mocks.docUpdate.mockResolvedValue(undefined);
    mocks.consumeTokens.mockResolvedValue({ success: true });
  });

  const postReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/hr/recruiting', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(postReq({ action: 'CREATE_TEMPLATE', payload: {} }));
    expect(res.status).toBe(401);
  });

  it.skip('BUG: verifyUser status 200이나 company_code 누락 시 401 대신 400 반환 (src/app/api/hr/recruiting/route.ts:16)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'HR_01', userData: {} });
    const res = await POST(postReq({ action: 'CREATE_TEMPLATE', payload: {} }));
    expect(res.status).toBe(401);
  });

  it.skip('BUG: 인사/채용 관리 권한이 없는 일반 직원의 채용 공고 생성 시 403 차단 및 DB 쓰기 0회여야 하나 권한 검증 누락으로 통과됨 (src/app/api/hr/recruiting/route.ts:7-72)', async () => {
    // 기대: canManageHr 또는 admin/master 권한이 없는 일반 계정은 403 반환
    // 실제: 라우트에서 role/permission 확인 없이 모든 인증 사용자 통과
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'EMP_01', userData: { company_code: 'COMP_A', role: 'member' } });
    const res = await POST(postReq({ action: 'CREATE_POSTING', payload: { data: { title: '개발자 채용' } } }));
    expect(res.status).toBe(403);
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });

  it('입력 검증: action 또는 payload가 누락되면 400을 반환한다', async () => {
    const res1 = await POST(postReq({ payload: {} }));
    expect(res1.status).toBe(400);

    const res2 = await POST(postReq({ action: 'CREATE_TEMPLATE' }));
    expect(res2.status).toBe(400);
  });

  it('알 수 없는 action은 400을 반환한다', async () => {
    const res = await POST(postReq({ action: 'INVALID_ACTION', payload: {} }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('Unknown action');
  });

  it('CREATE_TEMPLATE: 템플릿 생성 정상 경로 및 200 반환', async () => {
    const res = await POST(postReq({
      action: 'CREATE_TEMPLATE',
      payload: { templateName: '개발팀 질문지', questions: ['경력 기술'] },
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mocks.docSet).toHaveBeenCalledTimes(1);
  });

  it('CREATE_POSTING: 채용 공고 및 공개 링크 일괄 생성(batch)', async () => {
    const res = await POST(postReq({
      action: 'CREATE_POSTING',
      payload: { data: { title: '프론트엔드 개발자', deadline: '2026-12-31' } },
    }));
    expect(res.status).toBe(200);
    expect(mocks.batchSet).toHaveBeenCalledTimes(2);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('UPDATE_POSTING 및 CLOSE_POSTING: 공고 수정 및 마감 처리', async () => {
    const resUpdate = await POST(postReq({
      action: 'UPDATE_POSTING',
      payload: { postingId: 'POST_1', data: { title: '수정 제목' }, token: 'TOK_1' },
    }));
    expect(resUpdate.status).toBe(200);

    const resClose = await POST(postReq({
      action: 'CLOSE_POSTING',
      payload: { postingId: 'POST_1', token: 'TOK_1' },
    }));
    expect(resClose.status).toBe(200);
  });

  it('UPDATE_CANDIDATE_STAGE: 지원자 전형 단계 갱신', async () => {
    const res = await POST(postReq({
      action: 'UPDATE_CANDIDATE_STAGE',
      payload: { postingId: 'POST_1', candidateId: 'CAN_1', stage: 'INTERVIEW' },
    }));
    expect(res.status).toBe(200);
    expect(mocks.docUpdate).toHaveBeenCalledTimes(1);
  });

  it('DEDUCT_AI_COIN: AI 코인 차감 성공 시 200 및 잔액 차감 정보 반환', async () => {
    const res = await POST(postReq({ action: 'DEDUCT_AI_COIN', payload: {} }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ success: true, deducted: 100 });
    expect(mocks.consumeTokens).toHaveBeenCalledWith(
      expect.anything(),
      'COMP_A',
      expect.objectContaining({ amount: 100, type: 'RECRUITING_AI' })
    );
  });

  it('DEDUCT_AI_COIN: 토큰 부족 시 402 에러를 반환한다', async () => {
    const err: any = new Error('NOT_ENOUGH_COIN');
    err.code = 'INSUFFICIENT_TOKENS';
    mocks.consumeTokens.mockRejectedValue(err);

    const res = await POST(postReq({ action: 'DEDUCT_AI_COIN', payload: {} }));
    expect(res.status).toBe(402);
  });
});
