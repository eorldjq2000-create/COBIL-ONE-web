// @vitest-environment jsdom
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { renderHook, act } from '@testing-library/react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { BomMoveModal } from '@/components/production/bom/BomMoveModal';
import { useProduction } from '@/hooks/useProduction';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      company_code: 'COMP_DEMO',
      rank: 'STAFF',
      role: 'USER',
      branch: 'HQ',
      companyDefaultWriteRank: 'STAFF',
    },
    currentViewBranchId: 'HQ',
  }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isDemoMode: false }),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/hooks/production/fetchProductionData', () => ({
  fetchProductionData: vi.fn().mockResolvedValue({
    warehouses: [],
    boms: [],
    orders: [],
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('BOM UI & useProduction tests (PGR9-K3 Task C)', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('verifies BomMoveModal shows 준비 중 notice and disabled save button', () => {
    render(
      <BomMoveModal
        showMoveModal={{ id: 'bom-001', warehouse_ids: ['wh-1'] }}
        setShowMoveModal={vi.fn()}
        warehouses={[{ id: 'wh-1', name: '본사 1창고' }]}
        moveModalSelectedIds={['wh-1']}
        setMoveModalSelectedIds={vi.fn()}
        handleBomMove={vi.fn()}
      />
    );

    // 1. 준비 중 안내 문구 렌더링 검증
    expect(screen.getByText('BOM 창고 변경 준비 중')).toBeDefined();
    expect(
      screen.getByText('v2 자원 표준화에 따라 BOM 창고 소속 변경 기능은 서버 자원 보강 후 지원됩니다.')
    ).toBeDefined();

    // 2. 변경 사항 저장 버튼 비활성화 검증
    const saveBtn = screen.getByRole('button', { name: /변경 사항 저장 \(준비 중\)/ });
    expect(saveBtn).toBeDefined();
    expect(saveBtn.hasAttribute('disabled')).toBe(true);
  });

  it('verifies useProduction handleBomMove triggers toast.info and closes modal without backend call', async () => {
    const { result } = renderHook(() => useProduction());

    // 초기 상태에서 모달 오픈 시뮬레이션
    act(() => {
      result.current.setShowMoveModal({ id: 'bom-001', warehouse_ids: ['wh-1'] });
    });
    expect(result.current.showMoveModal).toEqual({ id: 'bom-001', warehouse_ids: ['wh-1'] });

    // handleBomMove 실행
    await act(async () => {
      await result.current.handleBomMove('bom-001', ['wh-2']);
    });

    // toast.info 호출 및 모달 닫힘 검증
    expect(toast.info).toHaveBeenCalledWith('BOM 창고 설정 변경 기능은 준비 중입니다.');
    expect(result.current.showMoveModal).toBeNull();
  });
});
