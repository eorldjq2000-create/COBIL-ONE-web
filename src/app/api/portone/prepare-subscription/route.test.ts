import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

const postReq = (body: any) =>
  new NextRequest('http://localhost/api/portone/prepare-subscription', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/portone/prepare-subscription', () => {
  let pendingDocsMap: Map<string, any>, mockCreate: any, mockSet: any, mockUpdate: any, mockPricingGet: any, mockCompanyGet: any, capturedDocIds: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    pendingDocsMap = new Map();
    capturedDocIds = [];
    mockCreate = vi.fn();
    mockSet = vi.fn().mockResolvedValue(undefined);
    mockUpdate = vi.fn().mockResolvedValue(undefined);
    mocks.verifyUser.mockResolvedValue({ uid: 'user_master_123', userData: { company_code: 'AUTH_COMPANY', role: 'master' } });
    mockPricingGet = vi.fn().mockResolvedValue({ exists: true, data: () => ({ priceCore: 10000, discountCore: 0, priceScm: 20000, discountScm: 0 }) });
    mockCompanyGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ serviceCredits: 0, activeModules: { scm: { status: 'ACTIVE' } } }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => ({
        doc: (id: string) => {
          if (col === 'SystemConfig') return { get: mockPricingGet };
          if (col === 'Companies') return { get: mockCompanyGet };
          if (col === 'PendingPayments') {
            capturedDocIds.push(id);
            return {
              create: vi.fn(async (data: any) => {
                mockCreate(data);
                if (pendingDocsMap.has(id)) { const err: any = new Error('Document already exists'); err.code = 6; throw err; }
                pendingDocsMap.set(id, { ...data });
              }),
              set: mockSet,
              update: mockUpdate,
              get: vi.fn(async () => ({ exists: pendingDocsMap.has(id), data: () => pendingDocsMap.get(id) })),
            };
          }
          return { get: vi.fn().mockResolvedValue({ exists: false }) };
        },
      }),
    });
  });

  it('1. 인증 없음 -> 401 + Firestore 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(401);
    expect(mockCreate).toHaveBeenCalledTimes(0);
    expect(mockSet).toHaveBeenCalledTimes(0); expect(mockUpdate).toHaveBeenCalledTimes(0);
    console.log('[Side-effect Check #1] 401 Unauthorized -> mockCreate: 0, mockSet: 0, mockUpdate: 0');
  });

  it('2. 인증 있음, master 아님 -> 403 + 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_normal', userData: { company_code: 'AUTH_COMPANY', role: 'member' } });
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(403);
    expect(mockCreate).toHaveBeenCalledTimes(0);
    expect(mockSet).toHaveBeenCalledTimes(0); expect(mockUpdate).toHaveBeenCalledTimes(0);
    console.log('[Side-effect Check #2] 403 Forbidden -> mockCreate: 0, mockSet: 0, mockUpdate: 0');
  });

  it('3. 본문에 amount: 1 및 client paymentId 를 넣어 보냄 -> 저장된 docId가 subscription_ 서버 생성값, amount가 서버 계산값', async () => {
    const res = await POST(postReq({ selectedModules: { core: true }, amount: 1, paymentId: 'evil_other_company_order' }));
    const json = await res.json();
    expect(res.status).toBe(200); expect(json.success).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const capturedId = capturedDocIds[0];
    expect(capturedId).toMatch(/^subscription_/); expect(capturedId).not.toBe('evil_other_company_order');
    const saved = mockCreate.mock.calls[0][0];
    expect(saved.paymentId).toBe(capturedId); expect(saved.paymentId).toMatch(/^subscription_/);
    expect(saved.paymentId).not.toBe('evil_other_company_order');
    expect(saved.amount).toBe(10000); expect(saved.amount).not.toBe(1);
    expect(saved.amount_source).toBe('server');
    console.log('[Tamper Check #3] Client sent amount: 1 vs Server saved amount:', saved.amount, '(amount_source:', saved.amount_source, ') | Client paymentId: evil_other_company_order vs Server docId:', capturedId);
  });

  it('4. 본문에 남의 company_code 를 넣어 보냄 -> 저장된 company_code 가 토큰의 값', async () => {
    const res = await POST(postReq({ selectedModules: { core: true }, company_code: 'HACKER_COMPANY', uid: 'HACKER_UID' }));
    expect(res.status).toBe(200); expect(mockCreate).toHaveBeenCalledTimes(1);
    const saved = mockCreate.mock.calls[0][0];
    expect(saved.company_code).toBe('AUTH_COMPANY'); expect(saved.company_code).not.toBe('HACKER_COMPANY');
    expect(saved.uid).toBe('user_master_123'); expect(saved.uid).not.toBe('HACKER_UID');
    console.log('[Isolation Check #4] Client sent company_code: HACKER_COMPANY vs Server saved company_code:', saved.company_code);
  });

  it('5. 정상 요청 -> PendingPayments 문서 1건 생성, amount_source === server', async () => {
    const res = await POST(postReq({ selectedModules: { core: true, scm: true } }));
    const json = await res.json();
    expect(res.status).toBe(200); expect(json.amount).toBe(30000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    const saved = mockCreate.mock.calls[0][0];
    expect(saved.type).toBe('subscription'); expect(saved.status).toBe('PENDING');
    expect(saved.amount).toBe(30000); expect(saved.amount_source).toBe('server');
    expect(saved.credits_applied).toBe(0); expect(pendingDocsMap.has(saved.paymentId)).toBe(true);
    console.log('[Normal Check #5] Saved PendingPayments with amount:', saved.amount, 'amount_source:', saved.amount_source);
  });

  it('6. docId별 Map 목: 이미 존재하는 id 충돌 시 409 + set/update 0회 + 기존 문서 내용 보존', async () => {
    const existingDoc = { type: 'subscription', paymentId: 'subscription_x', amount: 99999, status: 'SUCCESS', company_code: 'AUTH_COMPANY' };
    pendingDocsMap.set('subscription_x', { ...existingDoc });
    const uuidSpy = vi.spyOn(crypto, 'randomUUID').mockReturnValue('x' as any);
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe('Payment already exists');
    expect(mockSet).toHaveBeenCalledTimes(0); expect(mockUpdate).toHaveBeenCalledTimes(0);
    expect(pendingDocsMap.get('subscription_x')).toEqual(existingDoc);
    console.log('[Side-effect Check #6] 409 Conflict -> existing doc preserved in Map, mockSet: 0, mockUpdate: 0');
    uuidSpy.mockRestore();
  });

  it('7. 모듈 0개 선택 -> 400 + 쓰기 0회', async () => {
    const res = await POST(postReq({ selectedModules: {} }));
    expect(res.status).toBe(400); expect(mockCreate).toHaveBeenCalledTimes(0);
    expect(mockSet).toHaveBeenCalledTimes(0); expect(mockUpdate).toHaveBeenCalledTimes(0);
    console.log('[Side-effect Check #7] 400 Bad Request -> mockCreate: 0, mockSet: 0, mockUpdate: 0');
  });

  it('8. selectedModules: { constructor: true } -> 400 + 쓰기 0회', async () => {
    const res = await POST(postReq({ selectedModules: { constructor: true } }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Unknown module: constructor');
    expect(mockCreate).toHaveBeenCalledTimes(0);
    expect(mockSet).toHaveBeenCalledTimes(0); expect(mockUpdate).toHaveBeenCalledTimes(0);
    console.log('[Side-effect Check #8] 400 Bad Request (Prototype Key) -> mockCreate: 0, mockSet: 0, mockUpdate: 0');
  });

  it('9. 서비스 크레딧 적용 -> 차감 후 금액 저장/응답, 크레딧 전액 시 400 Use pay-with-credits', async () => {
    mockCompanyGet.mockResolvedValueOnce({ exists: true, data: () => ({ serviceCredits: 3000.5 }) });
    const resPartial = await POST(postReq({ selectedModules: { core: true } }));
    expect(resPartial.status).toBe(200);
    const jsonPartial = await resPartial.json();
    expect(jsonPartial.amount).toBe(7000); expect(mockCreate).toHaveBeenCalledTimes(1);
    const savedPartial = mockCreate.mock.calls[0][0];
    expect(savedPartial.amount).toBe(7000); expect(savedPartial.credits_applied).toBe(3000);
    console.log('[Credit Check #9a] Partial credits 3000.5 -> 3000 normalized: Base 10,000 - 3,000 = Saved/Response', savedPartial.amount);

    mockCompanyGet.mockResolvedValueOnce({ exists: true, data: () => ({ serviceCredits: 50000 }) });
    const resFull = await POST(postReq({ selectedModules: { core: true } }));
    expect(resFull.status).toBe(400);
    const jsonFull = await resFull.json();
    expect(jsonFull.error).toBe('Use pay-with-credits');
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockSet).toHaveBeenCalledTimes(0); expect(mockUpdate).toHaveBeenCalledTimes(0);
    console.log('[Credit Check #9b] Full credits covered -> 400 Use pay-with-credits, additional writes: 0');
  });

  it('10. invalid 결과 (예: discountCore=101로 인한 음수 가격) -> 400 + 쓰기 0회', async () => {
    mockPricingGet.mockResolvedValueOnce({ exists: true, data: () => ({ priceCore: 10000, discountCore: 101 }) });
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_PRICE');
    expect(mockCreate).toHaveBeenCalledTimes(0);
    expect(mockSet).toHaveBeenCalledTimes(0); expect(mockUpdate).toHaveBeenCalledTimes(0);
    console.log('[Invalid Check #10] 400 Bad Request (INVALID_PRICE) -> mockCreate: 0, mockSet: 0, mockUpdate: 0');
  });

  it('11. 회사 문서엔 serviceCredits 없음 + 사용자 데이터에 serviceCredits 9,999,999 -> 크레딧 0 으로 계산(저장·응답 amount 가 크레딧 미적용 금액과 같음, Use pay-with-credits 400 이 아님)', async () => {
    mockCompanyGet.mockResolvedValueOnce({ exists: true, data: () => ({}) });
    mocks.verifyUser.mockResolvedValueOnce({ uid: 'user_master_123', userData: { company_code: 'AUTH_COMPANY', role: 'master', serviceCredits: 9999999 } });
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.amount).toBe(10000); expect(mockCreate).toHaveBeenCalledTimes(1);
    const saved = mockCreate.mock.calls[0][0];
    expect(saved.amount).toBe(10000); expect(saved.credits_applied).toBe(0);
    console.log('[Credit Fallback Check #11] User has 9,999,999 credits, Company has none -> rawCredits: 0, finalPrice: 10000 (not 400 Use pay-with-credits)');
  });

  it('12. 회사 문서에 serviceCredits 3000 + 사용자 데이터에 9,999,999 -> 3000 만 차감된 금액', async () => {
    mockCompanyGet.mockResolvedValueOnce({ exists: true, data: () => ({ serviceCredits: 3000 }) });
    mocks.verifyUser.mockResolvedValueOnce({ uid: 'user_master_123', userData: { company_code: 'AUTH_COMPANY', role: 'master', serviceCredits: 9999999 } });
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.amount).toBe(7000); expect(mockCreate).toHaveBeenCalledTimes(1);
    const saved = mockCreate.mock.calls[0][0];
    expect(saved.amount).toBe(7000); expect(saved.credits_applied).toBe(3000);
    console.log('[Credit Single-Source Check #12] User has 9,999,999 credits, Company has 3000 -> only 3000 deducted, finalPrice: 7000');
  });
});
