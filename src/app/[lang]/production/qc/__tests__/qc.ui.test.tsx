// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import QcContent from '@/app/[lang]/production/qc/components/QcContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { company_code: 'COMP-A' } }),
}));

vi.mock('@/hooks/useVisionFeedback', () => ({
  useVisionFeedback: () => ({ submitting: false, handleSendFeedback: vi.fn() }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('Production QC UI', () => {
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

  it('QcContent: production-orders 자원의 listColumns 로 완료된 지시 목록을 렌더링하고 지어낸 필드는 노출하지 않는다', async () => {
    // production-orders listColumns: ['document_no', 'item_id', 'bom_id', 'routing_id', 'planned_quantity', 'due_date', 'status']
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/r/production-orders')) {
        return jsonResponse({
          rows: [
            {
              id: 'order-1',
              document_no: 'PRD-2026-999',
              item_id: 'item-uuid-10',
              bom_id: 'bom-uuid-1',
              routing_id: null,
              planned_quantity: '50.000000',
              due_date: '2026-11-30',
              status: 'COMPLETED',
              hallucinated_qc_field: 'SHOULD_NOT_RENDER',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [
            {
              id: 'item-uuid-10',
              sku: 'PROD-A',
              name: '스마트 브래킷 완제품',
              base_uom_id: 'uom-uuid-1',
              tracking_type: 'LOT',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      return jsonResponse({ rows: [] });
    });

    await act(async () => {
      render(<QcContent isEmbedded />);
    });

    await waitFor(() => {
      expect(screen.getByText('PRD-2026-999')).toBeTruthy();
      expect(screen.getByText('스마트 브래킷 완제품')).toBeTruthy();
    });

    // 지어낸 필드가 화면에 나타나지 않음을 검증
    expect(screen.queryByText('SHOULD_NOT_RENDER')).toBeNull();
  });

  it('QcContent: QC 판정 등록 시 POST /api/v2/r/quality-inspections 와 Idempotency-Key 가 1회 전송된다', async () => {
    const specId = 'b1b2c3d4-e5f6-4a1b-8c2d-1234567890ab';
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/r/quality-specs')) {
        return jsonResponse({ rows: [{ id: specId, row_version: 1, item_id: 'item-uuid-10',
          revision: '검사 기준 R2', valid_from: '2026-01-01', valid_to: null, status: 'ACTIVE' }] });
      }
      if (url.includes('/api/v2/r/production-orders')) {
        return jsonResponse({
          rows: [
            {
              id: 'order-1',
              document_no: 'PRD-2026-999',
              item_id: 'item-uuid-10',
              bom_id: 'a1b2c3d4-e5f6-4a1b-8c2d-1234567890ab',
              planned_quantity: '10.000000',
              status: 'COMPLETED',
            },
          ],
          limit: 50,
          offset: 0,
        });
      }
      if (url.includes('/api/v2/r/quality-inspections') && init?.method === 'POST') {
        return jsonResponse(
          {
            id: 'insp-new-1',
            document_no: 'QI-2026-001',
            quality_spec_id: specId,
            source_type: 'PRODUCTION_ORDER',
            source_id: 'order-1',
            status: 'PLANNED',
          },
          201
        );
      }
      return jsonResponse({ rows: [] });
    });

    await act(async () => {
      render(<QcContent isEmbedded />);
    });

    await waitFor(() => {
      expect(screen.getByText('PRD-2026-999')).toBeTruthy();
    });

    // 판정 모달 열기
    const judgeButton = screen.getByRole('button', { name: 'QC 검사 실행' });
    await act(async () => {
      fireEvent.click(judgeButton);
    });

    const selector = await screen.findByRole('combobox', { name: '검사 기준서' });
    const disabledSubmit = screen.getByRole('button', { name: '선택하세요' }) as HTMLButtonElement;
    expect(disabledSubmit.disabled).toBe(true);
    fireEvent.submit(disabledSubmit.closest('form')!);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    await screen.findByRole('option', { name: '검사 기준 R2' });
    fireEvent.change(selector, { target: { value: specId } });
    const submitButton = screen.getByRole('button', { name: '판정 등록' });
    await act(async () => {
      fireEvent.click(submitButton);
    });

    await waitFor(() => {
      const postCalls = fetchMock.mock.calls.filter(([path, opt]) =>
        String(path) === '/api/v2/r/quality-inspections' && opt?.method === 'POST'
      );
      expect(postCalls.length).toBe(1);
      const [_path, opt] = postCalls[0];
      const headers = new Headers(opt?.headers);
      expect(headers.get('idempotency-key')).toBeTruthy();
      expect(headers.get('content-type')).toBe('application/json');
      expect(JSON.parse(String(opt?.body))).toEqual({ quality_spec_id: specId,
        source_type: 'PRODUCTION_ORDER', source_id: 'order-1' });
    });
  });
});
