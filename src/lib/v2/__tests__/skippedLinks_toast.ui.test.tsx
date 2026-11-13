// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { toast } from 'sonner';
import { ShipmentRowActions } from '@/app/[lang]/orders/shipments/components/ShipmentRowActions';

const { v2Fetch, v2List } = vi.hoisted(() => ({
  v2Fetch: vi.fn(),
  v2List: vi.fn().mockResolvedValue({ rows: [] }),
}));
vi.mock('@/lib/v2/client', () => ({ v2Fetch, v2List }));

let currentT = (k: string) => k;
let currentUser = { uid: 'u1', role: 'admin', company_code: 'COMP_A', branch: 'HQ' };

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: currentT, language: 'ko' }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: currentUser }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/hooks/useLocalizedRouter', () => ({ useLocalizedRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

const dummyShipment = {
  id: 'ship-idem-1',
  status: 'READY',
  row_version: '1',
  lines: [{ sales_order_line_id: 'sol-1', quantity: '5' }],
};

describe('skippedLinks toast notification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentT = (k: string) => k;
    currentUser = { uid: 'u1', role: 'admin', company_code: 'COMP_A', branch: 'HQ' };
  });

  afterEach(() => {
    cleanup();
  });

  it('K1: skippedLinks 가 있으면 성공 토스트와 함께 경고 토스트', async () => {
    v2Fetch.mockResolvedValueOnce({ skippedLinks: ['L2'] });

    render(<ShipmentRowActions shipment={dummyShipment} />);

    fireEvent.click(screen.getByText('출하 확정'));
    fireEvent.click(screen.getByText('한 번 더 누르면 확정'));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
      expect(toast.warning).toHaveBeenCalledTimes(1);
      expect(toast.warning).toHaveBeenCalledWith(
        '출하는 처리됐지만 회계 전표가 자동으로 만들어지지 않았습니다. 회계 설정을 확인하세요.'
      );
    });
  });

  it('K2: skippedLinks 가 없으면 경고 토스트 없음', async () => {
    v2Fetch.mockResolvedValueOnce({ ok: true });

    render(<ShipmentRowActions shipment={dummyShipment} />);

    fireEvent.click(screen.getByText('출하 확정'));
    fireEvent.click(screen.getByText('한 번 더 누르면 확정'));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledTimes(1);
    });
    expect(toast.warning).toHaveBeenCalledTimes(0);
  });
});
