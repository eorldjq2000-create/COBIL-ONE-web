// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { QmsNcrsTab } from '@/components/qms/tabs/QmsNcrsTab';
import { QmsCapasTab } from '@/components/qms/tabs/QmsCapasTab';
import { QmsQueueTab } from '@/components/qms/tabs/QmsQueueTab';
import { QmsInstrumentsTab } from '@/components/qms/instruments/QmsInstrumentsTab';
import { QmsCalibrationHistory } from '@/components/qms/instruments/QmsCalibrationHistory';
import { useQmsData } from '@/components/qms/useQmsData';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

describe('QMS Tabs UI (listColumns 준수 및 지어낸 필드 방지)', () => {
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

  it('QmsNcrsTab: nonconformances 자원 listColumns 키만 표시하고 지어낸 필드는 노출하지 않는다', () => {
    const mockNcrs = [
      {
        id: 'ncr-1',
        document_no: 'NCR-2026-001',
        inspection_id: 'insp-1',
        lot_id: 'lot-1',
        description: '표면 스크래치 결함',
        status: 'OPEN',
        created_at: '2026-10-15T09:00:00Z',
        hallucinated_ncr_field: 'SHOULD_NOT_RENDER_NCR',
      },
    ];

    render(<QmsNcrsTab ncrs={mockNcrs as any} />);

    expect(screen.getByText('NCR-2026-001')).toBeTruthy();
    expect(screen.getByText('표면 스크래치 결함')).toBeTruthy();
    expect(screen.queryByText('SHOULD_NOT_RENDER_NCR')).toBeNull();
  });

  it('QmsCapasTab: capas 자원 listColumns 키만 표시하고 지어낸 필드는 노출하지 않는다', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        rows: [
          {
            id: 'capa-1',
            document_no: 'CAPA-2026-001',
            nonconformance_id: 'ncr-1',
            root_cause: '금형 마모로 인한 치수 편차',
            action_plan: '금형 긴급 연마 및 교체',
            status: 'OPEN',
            created_at: '2026-10-16T10:00:00Z',
            hallucinated_capa_field: 'SHOULD_NOT_RENDER_CAPA',
          },
        ],
      })
    );

    await act(async () => {
      render(<QmsCapasTab />);
    });

    await waitFor(() => {
      expect(screen.getByText('CAPA-2026-001')).toBeTruthy();
      expect(screen.getByText('금형 마모로 인한 치수 편차')).toBeTruthy();
    });
    expect(screen.queryByText('SHOULD_NOT_RENDER_CAPA')).toBeNull();
  });

  it('QmsQueueTab: quality-inspections listColumns 키만 표시하고 지어낸 필드는 노출하지 않는다', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        rows: [
          {
            id: 'insp-queue-1',
            document_no: 'QI-2026-888',
            quality_spec_id: 'spec-uuid-1',
            source_type: 'PURCHASE_RECEIPT',
            source_id: 'po-uuid-1',
            lot_id: 'LOT-999',
            status: 'PLANNED',
            created_at: '2026-10-17T11:00:00Z',
            hallucinated_queue_field: 'SHOULD_NOT_RENDER_QUEUE',
          },
        ],
      })
    );

    await act(async () => {
      render(<QmsQueueTab onSelectInspection={vi.fn()} />);
    });

    await waitFor(() => {
      expect(screen.getByText('QI-2026-888')).toBeTruthy();
      expect(screen.getByText('PURCHASE_RECEIPT')).toBeTruthy();
    });
    expect(screen.queryByText('SHOULD_NOT_RENDER_QUEUE')).toBeNull();
  });

  it('QmsInstrumentsTab: equipment 자원 listColumns 키만 표시하고 지어낸 필드는 노출하지 않는다', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        rows: [
          {
            id: 'eq-1',
            code: 'EQ-CAL-001',
            name: '정밀 마이크로미터',
            equipment_type: 'MEASURING_TOOL',
            status: 'ACTIVE',
            hallucinated_equip_field: 'SHOULD_NOT_RENDER_EQUIP',
          },
        ],
      })
    );

    await act(async () => {
      render(<QmsInstrumentsTab />);
    });

    await waitFor(() => {
      expect(screen.getByText('EQ-CAL-001')).toBeTruthy();
      expect(screen.getByText('정밀 마이크로미터')).toBeTruthy();
    });
    expect(screen.queryByText('SHOULD_NOT_RENDER_EQUIP')).toBeNull();
  });

  it('QmsCalibrationHistory: calibrations listColumns 키만 표시하고 지어낸 필드는 노출하지 않는다', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        rows: [
          {
            id: 'cal-1',
            instrument_code: 'EQ-CAL-001',
            calibrated_on: '2026-10-20',
            due_on: '2027-10-20',
            result: 'PASS',
            certificate_file_id: 'cert-file-uuid',
            created_at: '2026-10-20T14:00:00Z',
            hallucinated_calib_field: 'SHOULD_NOT_RENDER_CALIB',
          },
        ],
      })
    );

    await act(async () => {
      render(
        <QmsCalibrationHistory
          instrument={{ code: 'EQ-CAL-001', name: '정밀 마이크로미터' }}
          onClose={vi.fn()}
          onRecordAdded={vi.fn()}
        />
      );
    });

    await waitFor(() => {
      expect(screen.getByText('PASS')).toBeTruthy();
      expect(screen.getByText('2026-10-20')).toBeTruthy();
    });
    expect(screen.queryByText('SHOULD_NOT_RENDER_CALIB')).toBeNull();
  });

  it('useQmsData: API 조회 실패 시 삼키지 않고 error 상태를 노출한다', async () => {
    fetchMock.mockRejectedValueOnce(new Error('네트워크 연결 끊김'));

    const { result } = renderHook(() => useQmsData());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe('네트워크 연결 끊김');
      expect(result.current.holdsError).toBe(true);
    });
  });
});
