// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { QmsNcrsTab } from '@/components/qms/tabs/QmsNcrsTab';
import { QmsInstrumentsTab } from '@/components/qms/instruments/QmsInstrumentsTab';
import { QmsInspectionEntryModal } from '@/components/qms/modals/QmsInspectionEntryModal';
import { toast } from 'sonner';

const tMock = (k: string) => k;

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: tMock }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { company_code: 'COMP-A' } }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('@/hooks/useConfirm', () => ({
  useConfirm: () => vi.fn().mockResolvedValue(true),
}));

describe('QMS 3차 보완 규격 UI 검증 (탭·모달)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('QmsNcrsTab: transition 실패 시 생성 CAPA를 취소하여 남는 활성 데이터 0건 (B)', async () => {
    const mockNcr = {
      id: 'ncr-fail-1',
      document_no: 'NCR-2026-999',
      inspection_id: 'insp-1',
      lot_id: 'lot-1',
      description: '부품 크랙 발생',
      status: 'INVESTIGATING',
      created_at: '2026-10-25T10:00:00Z',
    };

    const activeCapas = new Set<string>();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/capas/capa-new/cancel')) {
        expect(init?.method).toBe('POST');
        expect(JSON.parse(String(init?.body))).toEqual({ reason: 'NCR escalation failed' });
        activeCapas.delete('capa-new');
        return jsonResponse({ id: 'capa-new', row_version: 2 });
      }
      if (url.includes('/api/v2/r/capas')) {
        activeCapas.add('capa-new');
        return jsonResponse({ id: 'capa-new', document_no: 'CAPA-2026-NEW' }, 201);
      }
      if (url.includes('/transition')) {
        expect(JSON.parse(String(init?.body))).toEqual({ from: 'INVESTIGATING', to: 'CAPA' });
        return jsonResponse({ message: '상태 전이 실패(권한 부족)' }, 400);
      }
      return jsonResponse({ rows: [] });
    });

    render(<QmsNcrsTab ncrs={[mockNcr]} />);

    const escalateBtn = screen.getByRole('button', { name: 'CAPA 승격' }) as HTMLButtonElement;
    expect(escalateBtn.disabled).toBe(true);

    const planInput = screen.getByPlaceholderText('시정 조치 계획 입력 (필수)');
    await act(async () => {
      fireEvent.change(planInput, { target: { value: '긴급 라인 점검 및 재작업 지시' } });
    });

    expect(escalateBtn.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(escalateBtn);
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
      expect(activeCapas.size).toBe(0);
      expect(fetchMock.mock.calls.filter(([path]) => String(path).endsWith('/cancel'))).toHaveLength(1);
    });
  });

  it('QmsInstrumentsTab: equipment 조회 실패 시 instruments-fetch-error 표시 (C)', async () => {
    fetchMock.mockRejectedValueOnce(new Error('계측기 네트워크 단절'));

    await act(async () => {
      render(<QmsInstrumentsTab />);
    });

    await waitFor(() => {
      const err = screen.getByTestId('instruments-fetch-error');
      expect(err).toBeTruthy();
      expect(err.textContent).toContain('계측기 네트워크 단절');
    });
  });

  it('QmsInspectionEntryModal: lot_size 누락 시 qms-lot-size-missing 및 제출 비활성 (C)', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/quality-specs')) {
        return jsonResponse({
          rows: [
            {
              id: 'spec-1',
              item_key: 'MAT-001',
              version: 1,
              aql_level: 'II',
              aql_value: 2.5,
              items: [{ item_no: 1, name: '외관', type: 'PASS_FAIL', critical: true }],
            },
          ],
        });
      }
      return jsonResponse({ rows: [] });
    });

    const mockInspection = {
      id: 'insp-entry-1',
      item_code: 'MAT-001',
      item: { sku_code: 'MAT-001', item_name: '테스트 품목' },
      lot_size: 0,
      lot: { lot_number: 'LOT-NO-SIZE' },
    };

    await act(async () => {
      render(
        <QmsInspectionEntryModal
          isOpen={true}
          onClose={vi.fn()}
          inspection={mockInspection as any}
          onCompleted={vi.fn()}
        />
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('qms-lot-size-missing')).toBeTruthy();
      const submitBtn = screen.getByRole('button', { name: '선택하세요' }) as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(true);
    });
  });
});
