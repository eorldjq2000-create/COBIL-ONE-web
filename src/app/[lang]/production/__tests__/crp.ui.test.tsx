// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import CrpContainer from '@/components/production/crp/CrpContainer';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe('CrpContainer UI test (PGR9-K3)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('renders CRP loads using only listColumns and verifies POST engine call with real mrp_run_id', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/crp-loads')) {
        return jsonResponse({
          rows: [
            {
              id: 'load-1',
              crp_run_id: 'crp-run-001',
              work_center_id: 'WC-PRESS-01',
              bucket_date: '2026-11-02',
              capacity_minutes: '2400',
              load_minutes: '1800',
              invented_fake_field: 'CRITICAL_GHOST_DATA',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/mrp-runs')) {
        return jsonResponse({
          rows: [
            {
              id: 'mrp-run-real-999',
              mps_plan_id: 'mps-001',
              idempotency_key: 'idem-1',
              basis_at: '2026-11-01T00:00:00Z',
              status: 'COMPLETED',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/engines/crp/run')) {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ rows: [], limit: 50, offset: 0 });
    });

    render(<CrpContainer />);

    // 1. 목록 렌더링 검증
    await waitFor(() => {
      expect(screen.getByText('WC-PRESS-01')).toBeDefined();
    });

    // 2. 자원에 없는 임의 필드 비노출 검증 (지어낸 필드 방지 단언)
    expect(screen.queryByText('CRITICAL_GHOST_DATA')).toBeNull();

    // 3. 계산 버튼 활성화 및 클릭 시 POST /api/v2/engines/crp/run 호출 확인
    const calcBtn = screen.getByRole('button', { name: /^계산$/ });
    expect(calcBtn.hasAttribute('disabled')).toBe(false);
    fireEvent.click(calcBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/v2/engines/crp/run'));
      expect(postCall).toBeDefined();
      expect(postCall?.[1]?.method).toBe('POST');
      const body = JSON.parse(String(postCall?.[1]?.body));
      expect(body.mrp_run_id).toBe('mrp-run-real-999'); // 실제 ID 전송 단언
    });
  });

  it('disables calculate button when mrpRunId is absent', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/mrp-runs')) {
        return jsonResponse({ rows: [], limit: 50, offset: 0 }); // MRP 이력 없음
      }
      return jsonResponse({ rows: [], limit: 50, offset: 0 });
    });

    render(<CrpContainer />);

    await waitFor(() => {
      const calcBtn = screen.getByRole('button', { name: /^계산$/ });
      expect(calcBtn.hasAttribute('disabled')).toBe(true);
    });
  });
});
