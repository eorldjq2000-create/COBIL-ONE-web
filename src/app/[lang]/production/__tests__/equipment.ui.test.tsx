// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import EquipmentContent from '@/app/[lang]/production/equipment/components/EquipmentContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, formatCurrency: (n: number) => String(n) }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { company_code: 'COMP_DEMO' } }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

describe('EquipmentContent UI test (PGR9-K3)', () => {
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

  it('renders equipment list using listColumns and verifies maintenance work order POST with Idempotency-Key', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/r/maintenance-work-orders') && init?.method === 'POST') {
        return jsonResponse({ id: 'mwo-1', document_no: 'MWO-2026-0001' }, 201);
      }
      if (url.includes('/api/v2/r/equipment')) {
        return jsonResponse({
          rows: [
            {
              id: '00000000-0000-0000-0000-000000000001',
              code: 'EQ-CNC-01',
              name: '초정밀 5축 CNC 가공기',
              equipment_type: 'CNC',
              status: 'ACTIVE',
              ghost_equip_spec: 'GHOST_SPEC_DATA',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/toolings')) {
        return jsonResponse({
          rows: [
            {
              id: '00000000-0000-0000-0000-000000000002',
              code: 'EQ-CNC-01',
              name: '금형 A-1',
              life_shots: '100000',
              current_shots: '95000',
              status: 'ACTIVE',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/maintenance-plans')) {
        return jsonResponse({
          rows: [],
          limit: 50,
          offset: 0,
        });
      }
      return jsonResponse({ rows: [], limit: 50, offset: 0 });
    });

    render(<EquipmentContent />);

    // 1. 목록 렌더링 검증
    await waitFor(() => {
      expect(screen.getByText('초정밀 5축 CNC 가공기')).toBeDefined();
    });

    // 2. 자원에 없는 임의 필드 비노출 검증 (지어낸 필드 방지 단언)
    expect(screen.queryByText('GHOST_SPEC_DATA')).toBeNull();

    // 3. 작업지시서 발행 버튼(90% 이상 마모 시 노출됨) 클릭 -> POST /api/v2/r/maintenance-work-orders + Idempotency-Key
    const workOrderBtn = screen.getByRole('button', { name: /정비 지시서 발행/ });
    fireEvent.click(workOrderBtn);

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        (c) => String(c[0]).includes('/api/v2/r/maintenance-work-orders') && c[1]?.method === 'POST'
      );
      expect(postCall).toBeDefined();
      const headers = new Headers(postCall?.[1]?.headers);
      expect(headers.get('idempotency-key')).toBeTruthy();
    });
  });
});
