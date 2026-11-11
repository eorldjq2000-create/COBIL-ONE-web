import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import * as outbound from '@/server/outbound';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { executeAi } from '@/server/ai/w4/execute';
import { upsertAiPolicy } from '@/server/ai/w4/policy';
import { HttpError } from '@/server/http/errors';

describe('W4 AI Boundary & Policy Guard Tests (PG)', () => {
  let env: KpiEnv;
  let safeFetchSpy: any;

  beforeAll(async () => {
    env = await initKpiEnv();
    await env.db.query(
      `INSERT INTO app.token_ledger (id, company_id, event_type, amount, source_type, source_id, idempotency_key)
       VALUES ($1, $2, 'GRANT', 100000, 'ADMIN', $3, $4)`,
      [crypto.randomUUID(), env.seed.companyAId, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]
    );
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    safeFetchSpy = vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({ text: 'mock response', usage: { input: 10, output: 20 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
  });

  it('opt-out (정책 미동의/부재) 시 AI 실행 차단 및 외부 송신 0회', async () => {
    // 1. 정책이 없는 회사 환경에서 실행 시도
    const testCompanyId = env.seed.companyBId; // 정책 미등록 상태
    safeFetchSpy.mockClear();

    await expect(
      executeAi(
        env.db as any,
        testCompanyId,
        env.seed.memberBId,
        {
          purpose: 'SUMMARY',
          model: 'gemini-1.5-pro',
          prompt: '안전한 일반 텍스트 요약 요청입니다.',
        },
        'idem-key-optout-1'
      )
    ).rejects.toThrow(HttpError);

    expect(safeFetchSpy).not.toHaveBeenCalled();
  });

  it('동의 만료(valid_to 경과) 정책인 경우 AI 실행 차단 및 외부 송신 0회', async () => {
    const expiredCompanyId = env.seed.companyAId;
    await upsertAiPolicy(env.db as any, expiredCompanyId, {
      version_no: 1,
      opted_in: true,
      allowed_purposes: ['SUMMARY'],
      allowed_models: ['gemini-1.5-pro'],
      valid_from: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      valid_to: new Date(Date.now() - 1000).toISOString(), // 이미 만료됨
    });

    safeFetchSpy.mockClear();

    await expect(
      executeAi(
        env.db as any,
        expiredCompanyId,
        env.seed.memberAId,
        {
          purpose: 'SUMMARY',
          model: 'gemini-1.5-pro',
          prompt: '만료 검증 프롬프트',
        },
        'idem-key-expired-1'
      )
    ).rejects.toThrow(HttpError);

    expect(safeFetchSpy).not.toHaveBeenCalled();
  });

  it('허용되지 않은 모델 또는 목적 요청 시 실행 차단 및 외부 송신 0회', async () => {
    await upsertAiPolicy(env.db as any, env.seed.companyAId, {
      version_no: 2,
      opted_in: true,
      allowed_purposes: ['SUMMARY'],
      allowed_models: ['gemini-1.5-pro'],
      valid_from: new Date(Date.now() - 1000).toISOString(),
      valid_to: null,
    });

    safeFetchSpy.mockClear();

    // 불허 모델
    await expect(
      executeAi(
        env.db as any,
        env.seed.companyAId,
        env.seed.memberAId,
        {
          purpose: 'SUMMARY',
          model: 'unapproved-gpt-5',
          prompt: '불허 모델 테스트',
        },
        'idem-key-unapproved-model'
      )
    ).rejects.toThrow(HttpError);

    expect(safeFetchSpy).not.toHaveBeenCalled();

    // 불허 목적
    await expect(
      executeAi(
        env.db as any,
        env.seed.companyAId,
        env.seed.memberAId,
        {
          purpose: 'UNAPPROVED_MARKETING',
          model: 'gemini-1.5-pro',
          prompt: '불허 목적 테스트',
        },
        'idem-key-unapproved-purpose'
      )
    ).rejects.toThrow(HttpError);

    expect(safeFetchSpy).not.toHaveBeenCalled();
  });

  it('원문에 주민등록번호 또는 계좌번호가 포함된 경우 외부 전송 전 즉시 거절 및 송신 0회', async () => {
    safeFetchSpy.mockClear();

    // 주민번호 포함
    await expect(
      executeAi(
        env.db as any,
        env.seed.companyAId,
        env.seed.memberAId,
        {
          purpose: 'SUMMARY',
          model: 'gemini-1.5-pro',
          prompt: '고객 정보 주민번호: 900101-1234567 분석 요청',
        },
        'idem-key-rrn-1'
      )
    ).rejects.toThrow(HttpError);

    expect(safeFetchSpy).not.toHaveBeenCalled();

    // 계좌번호 포함
    await expect(
      executeAi(
        env.db as any,
        env.seed.companyAId,
        env.seed.memberAId,
        {
          purpose: 'SUMMARY',
          model: 'gemini-1.5-pro',
          prompt: '급여 이체 계좌: 110-123-456789 입금 내역 요약',
        },
        'idem-key-bank-1'
      )
    ).rejects.toThrow(HttpError);

    expect(safeFetchSpy).not.toHaveBeenCalled();
  });

  it('송신 허용 목록 밖 임의 업체 URL 호출 시 safeFetch 단에서 차단', async () => {
    vi.restoreAllMocks(); // 실제 safeFetch 동작 검증

    await expect(
      executeAi(
        env.db as any,
        env.seed.companyAId,
        env.seed.memberAId,
        {
          purpose: 'SUMMARY',
          model: 'gemini-1.5-pro',
          prompt: '안전한 프롬프트',
        },
        'idem-key-evil-url',
        { endpointUrl: 'https://evil-unapproved-ai-vendor.com/v1/chat' }
      )
    ).rejects.toThrow(/OUTBOUND_BLOCKED_HOST/);
  });
});
