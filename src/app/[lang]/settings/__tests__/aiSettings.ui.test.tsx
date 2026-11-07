import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import AiCoinHistorySection from '@/components/settings/AiCoinHistorySection';
import AiTokenLotsSection from '@/components/settings/AiTokenLotsSection';
import { setAuthProviderForTest } from '@/lib/v2/auth';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

describe('AI Settings UI Tests (v2 Compliance)', () => {
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
  });

  it('AiCoinHistorySection: listColumns 키만 있는 가짜 응답으로 목록이 그려진다', async () => {
    // 자원 정의(subscription_ai_portal_ai.ts)의 listColumns 키만 포함된 가짜 응답
    const mockRows = [
      {
        interaction_id: '11111111-1111-1111-1111-111111111111',
        model: 'gpt-4o-mini',
        cost_krw: 1500,
        occurred_at: '2026-11-08T00:00:00.000Z',
        idempotency_key: 'idemp-ai-1',
        created_at: '2026-11-08T00:00:00.000Z',
      },
    ];

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rows: mockRows, limit: 50, offset: 0 }),
    }) as any;

    render(<AiCoinHistorySection appUser={{ company_code: 'COMP_01' }} />);

    await waitFor(() => {
      expect(screen.getByText('gpt-4o-mini')).toBeDefined();
      expect(screen.getByText('-1,500 원')).toBeDefined();
    });
  });

  it('지어낸 필드 방지 단언: 가짜 응답에 자원에 없는 키가 있어도 화면에 노출되지 않는다', async () => {
    const mockRowsWithFabricated = [
      {
        interaction_id: '22222222-2222-2222-2222-222222222222',
        model: 'claude-3-5-sonnet',
        cost_krw: 2400,
        occurred_at: '2026-11-08T00:00:00.000Z',
        idempotency_key: 'idemp-ai-2',
        created_at: '2026-11-08T00:00:00.000Z',
        // 자원 정의(ai_usage_ledger)에 없는 임의의 가짜 필드
        fabricated_bonus_coin: 'FABRICATED_GHOST_COIN_VALUE_99999',
        fake_refund_status: 'FAKE_STATUS_INVENTED',
      },
    ];

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rows: mockRowsWithFabricated, limit: 50, offset: 0 }),
    }) as any;

    render(<AiCoinHistorySection appUser={{ company_code: 'COMP_01' }} />);

    await waitFor(() => {
      expect(screen.getByText('claude-3-5-sonnet')).toBeDefined();
    });

    // 자원에 없는 가짜 필드가 화면에 렌더링되지 않음을 엄격히 단언
    expect(screen.queryByText(/FABRICATED_GHOST_COIN_VALUE_99999/)).toBeNull();
    expect(screen.queryByText(/FAKE_STATUS_INVENTED/)).toBeNull();
  });

  it('AiTokenLotsSection: v2 자원 준비 중 안내가 정상 렌더링된다', () => {
    render(<AiTokenLotsSection />);

    expect(screen.getByText('AI 토큰 보유 현황')).toBeDefined();
    expect(
      screen.getByText('AI 토큰 묶음 현황 및 환불 관리는 v2 자원 연결 준비 중입니다.')
    ).toBeDefined();
  });
});
