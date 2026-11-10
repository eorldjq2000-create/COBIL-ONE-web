// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, act, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getRowActions, actionErrorMessage, kpiCounts, buildConfirmPayload, LEGACY_READY_NO_LINES_MSG } from './shipmentRowActions.logic';
import ShipmentsContent from './ShipmentsContent';
import { ShipmentRowActions } from './ShipmentRowActions';
import { subscribeScoped } from '@/lib/branch/clientScope';
import { v2List, v2Fetch } from '@/lib/v2/client';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { apiFetch } from '@/lib/apiClient';

expect.extend({
  toBeInTheDocument(received: any) {
    const pass = received !== null && received !== undefined && (received.ownerDocument?.body?.contains(received) ?? false);
    return {
      pass,
      message: () => `expected element to ${pass ? 'not ' : ''}be in document`,
    };
  },
});

declare module 'vitest' {
  interface Assertion<T = any> {
    toBeInTheDocument(): T;
  }
}

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A' },
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('@/components/common/SnapScrollContainer', () => ({
  default: ({ children }: { children: React.ReactNode }) => React.createElement('div', null, children),
}));

vi.mock('./TradeComplianceEngine', () => ({
  TradeComplianceEngine: () => React.createElement('div', { 'data-testid': 'compliance-engine' }),
}));

vi.mock('@/lib/branch/clientScope', () => ({
  subscribeScoped: vi.fn(() => vi.fn()),
}));

vi.mock('@/lib/v2/client', () => ({
  v2List: vi.fn().mockResolvedValue({ rows: [] }),
  v2Fetch: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('@/hooks/v2/useV2Realtime', () => ({
  useV2Realtime: vi.fn(),
}));

vi.mock('@/lib/apiClient', () => ({
  apiFetch: vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
}));

const hist = (status: string) => ({ status_history: [{ status: 'READY' }, { status }] });

describe('getRowActions', () => {
  it('READY → confirm', () => expect(getRowActions({ status: 'READY' }, true)).toEqual(['confirm']));
  it('SHIPPED → deliver', () => expect(getRowActions({ status: 'SHIPPED' }, true)).toEqual(['deliver']));
  it('PARTIAL_SHIPPED → deliver', () => expect(getRowActions({ status: 'PARTIAL_SHIPPED' }, true)).toEqual(['deliver']));
  it('전량반품 SHIPPED → 없음', () =>
    expect(getRowActions({ status: 'SHIPPED', return_status: 'FULL' }, true)).toEqual([]));
  it('DELIVERED → 없음', () => expect(getRowActions({ status: 'DELIVERED' }, true)).toEqual([]));
  it('CANCELED → 없음', () => expect(getRowActions({ status: 'CANCELED' }, true)).toEqual([]));
  it('status 없이 history 끝 SHIPPED → deliver', () => expect(getRowActions(hist('SHIPPED'), true)).toEqual(['deliver']));
  it('canManage false → 없음', () => expect(getRowActions({ status: 'READY' }, false)).toEqual([]));
});

describe('actionErrorMessage', () => {
  it('LEGACY_READY_NO_LINES → 안내 문구', () =>
    expect(actionErrorMessage('LEGACY_READY_NO_LINES', 'x')).toBe(LEGACY_READY_NO_LINES_MSG));
  it('그 외 → 서버 문구', () => expect(actionErrorMessage('INVALID_STATUS', '상태 오류')).toBe('상태 오류'));
});

describe('kpiCounts', () => {
  it('취소 제외·history 판독·DELIVERED 분리', () => {
    const list = [
      { status: 'READY' },
      { status: 'CANCELED' },
      { status: 'CANCELLED' },
      { status: 'PARTIAL_SHIPPED' },
      hist('SHIPPED'),
      { status: 'DELIVERED' },
    ];
    expect(kpiCounts(list)).toEqual({ ready: 1, shipped: 2, delivered: 1 });
  });
});

describe('ShipmentsContent v2 migration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('ShipmentsContent 컴포넌트 마운트 시 Firestore 구독 함수가 호출되지 않고 v2List가 호출된다', async () => {
    render(React.createElement(ShipmentsContent));
    expect(subscribeScoped).not.toHaveBeenCalled();
    expect(v2List).toHaveBeenCalledWith('shipments', expect.anything(), expect.anything());
  });

  it('Supabase Realtime 신호 수신 시 출하 목록이 갱신되어 최신 송장 번호가 렌더링된다', async () => {
    let realtimeCb: (() => void) | null = null;
    vi.mocked(useV2Realtime).mockImplementation((_cc, _tables, cb) => {
      realtimeCb = cb as () => void;
      return null;
    });
    vi.mocked(v2List).mockResolvedValue({
      rows: [
        {
          id: 'shp-1',
          document_no: 'SHP-20261110-0001',
          status: 'READY',
        },
      ],
      limit: 200,
      offset: 0,
    });

    render(React.createElement(ShipmentsContent));
    if (realtimeCb) {
      await act(async () => {
        (realtimeCb as any)();
      });
    }

    await waitFor(() => {
      expect(screen.getByText('SHP-20261110-0001')).toBeInTheDocument();
    });
  });
});

describe('ShipmentRowActions v2 confirm', () => {
  it('출하 확정 실행 시 POST /api/v2/shipments/[id]/confirm으로 row_version과 라인 데이터를 전송한다', async () => {
    const shipment = {
      id: 'a1b2c3d4-e5f6-4a5b-8c9d-0e1f2a3b4c5d',
      status: 'READY',
      row_version: '1',
      lines: [{ sales_order_line_id: 'b1b2c3d4-e5f6-4a5b-8c9d-0e1f2a3b4c5d', quantity: '5' }],
    };
    const { getByText } = render(React.createElement(ShipmentRowActions, { shipment }));
    const btn = getByText('출하 확정');
    fireEvent.click(btn);
    const confirmBtn = getByText('한 번 더 누르면 확정');
    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(v2Fetch).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v2\/shipments\/[a-f0-9-]+\/confirm/),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
          body: expect.stringContaining('row_version'),
        }),
      );
    });
  });

  it('buildConfirmPayload는 serialsMap과 lot_id를 v2 lines에 올바르게 매핑한다', () => {
    const shipment = {
      row_version: '2',
      lines: [{ sales_order_line_id: 'sol-1', quantity: '2', lot_id: 'lot-1', item_key: 'item-1' }],
    };
    const payload = buildConfirmPayload(shipment, { 'item-1': ['SER-999'] });
    expect(payload).toEqual({
      row_version: '2',
      lines: [{ sales_order_line_id: 'sol-1', quantity: '2', lot_id: 'lot-1', serial_id: 'SER-999' }],
    });
  });
});


