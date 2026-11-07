// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import QmsDashboardView from '@/components/qms/QmsDashboardView';
import { CertificationModal } from '@/components/certifications/CertificationModal';

const tMock = (k: string) => k;

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: tMock }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { company_code: 'COMP-A' } }),
}));

vi.mock('@/contexts/GuideTourContext', () => ({
  useGuideTour: () => ({ startTour: vi.fn(), isTourOpen: false }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('QMS 3차 보완 규격 UI 검증 (대시보드·인증서)', () => {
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

  it('QmsDashboardView: useQmsData 실패 시 qms-fetch-error 에 에러를 표시한다 (D)', async () => {
    fetchMock.mockRejectedValueOnce(new Error('QMS 백엔드 연결 실패'));

    await act(async () => {
      render(<QmsDashboardView />);
    });

    await waitFor(() => {
      const err = screen.getByTestId('qms-fetch-error');
      expect(err).toBeTruthy();
      expect(err.textContent).toContain('QMS 백엔드 연결 실패');
    });
  });

  it('CertificationModal: 입력값 미충족 시 버튼 비활성(선택하세요), 입력 후 올바른 본문 전송 (A)', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/quality-certificates')) {
        return jsonResponse({ id: 'cert-1', certificate_no: 'CERT-2026-X' }, 201);
      }
      return jsonResponse({ rows: [] });
    });

    await act(async () => {
      render(<CertificationModal isOpen={true} onClose={vi.fn()} onSuccess={vi.fn()} />);
    });

    const submitBtn = screen.getByRole('button', { name: '선택하세요' }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    const certNoInput = screen.getByPlaceholderText('인증번호 입력');
    const sourceIdInput = screen.getByPlaceholderText('연계 대상 ID 입력 (예: 품목 ID, 공정 ID)');

    await act(async () => {
      fireEvent.change(certNoInput, { target: { value: 'CERT-2026-X' } });
      fireEvent.change(sourceIdInput, { target: { value: 'item-uuid-custom' } });
    });

    expect(screen.getByRole('button', { name: '저장' })).toBeTruthy();
    const activeBtn = screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;
    expect(activeBtn.disabled).toBe(false);

    const form = activeBtn.closest('form')!;
    await act(async () => {
      fireEvent.submit(form);
    });

    await waitFor(() => {
      const certCall = fetchMock.mock.calls.find(([path]) => String(path).includes('/api/v2/r/quality-certificates'));
      expect(certCall).toBeTruthy();
      const body = JSON.parse(String(certCall?.[1]?.body));
      expect(body.certificate_no).toBe('CERT-2026-X');
      expect(body.source_id).toBe('item-uuid-custom');
      expect(body.source_id).not.toContain('00000000');
    });
  });
});
