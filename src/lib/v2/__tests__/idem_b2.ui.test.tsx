// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup, renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ShipmentRowActions } from '@/app/[lang]/orders/shipments/components/ShipmentRowActions';
import { WaybillModal } from '@/app/[lang]/orders/shipments/components/WaybillModal';
import { useShipmentCreator } from '@/hooks/useShipmentCreator';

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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('Idempotency & Dependency Safeguards (PGR38-ID2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentT = (k: string) => k;
    currentUser = { uid: 'u1', role: 'admin', company_code: 'COMP_A', branch: 'HQ' };
  });

  afterEach(() => {
    cleanup();
  });

  describe('1. ShipmentRowActions confirm idempotency', () => {
    const dummyShipment = {
      id: 'ship-idem-1',
      status: 'READY',
      row_version: '1',
      lines: [{ sales_order_line_id: 'sol-1', quantity: '5' }],
    };

    it('(a) 첫 호출 실패 시 재시도하면 동일한 Idempotency-Key 유지, (c) 키가 유효한 UUID', async () => {
      v2Fetch
        .mockRejectedValueOnce(Object.assign(new Error('서버 에러'), { status: 500, code: 'INTERNAL' }))
        .mockResolvedValueOnce({ ok: true });

      render(<ShipmentRowActions shipment={dummyShipment} />);

      // 1회차 클릭 (arm -> confirm)
      fireEvent.click(screen.getByText('출하 확정'));
      fireEvent.click(screen.getByText('한 번 더 누르면 확정'));

      await waitFor(() => {
        expect(v2Fetch).toHaveBeenCalledTimes(1);
      });

      // 2회차 재시도 클릭
      fireEvent.click(screen.getByText('출하 확정'));
      fireEvent.click(screen.getByText('한 번 더 누르면 확정'));

      await waitFor(() => {
        expect(v2Fetch).toHaveBeenCalledTimes(2);
      });

      const key1 = v2Fetch.mock.calls[0][1]?.headers?.['Idempotency-Key'];
      const key2 = v2Fetch.mock.calls[1][1]?.headers?.['Idempotency-Key'];

      expect(key1).toBeTruthy();
      expect(key1).toMatch(UUID_REGEX);
      expect(key1).toBe(key2);
    });

    it('(b) 성공 후 새로운 작업 시 새 Idempotency-Key 생성', async () => {
      v2Fetch
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: true });

      render(<ShipmentRowActions shipment={dummyShipment} />);

      // 첫 번째 성공 작업
      fireEvent.click(screen.getByText('출하 확정'));
      fireEvent.click(screen.getByText('한 번 더 누르면 확정'));

      await waitFor(() => {
        expect(v2Fetch).toHaveBeenCalledTimes(1);
      });

      // 두 번째 작업
      fireEvent.click(screen.getByText('출하 확정'));
      fireEvent.click(screen.getByText('한 번 더 누르면 확정'));

      await waitFor(() => {
        expect(v2Fetch).toHaveBeenCalledTimes(2);
      });

      const key1 = v2Fetch.mock.calls[0][1]?.headers?.['Idempotency-Key'];
      const key2 = v2Fetch.mock.calls[1][1]?.headers?.['Idempotency-Key'];

      expect(key1).toBeTruthy();
      expect(key2).toBeTruthy();
      expect(key1).not.toBe(key2);
    });
  });

  describe('2. WaybillModal waybill add idempotency', () => {
    const dummyShipment = {
      id: 'ship-waybill-1',
      shipment_no: 'SHP-WB-001',
      client_name: '테스트 고객사',
      waybills: [],
    };

    it('(a) 첫 추가 실패 시 재시도하면 동일한 Idempotency-Key, (b) 성공 후 재추가 시 다른 키', async () => {
      v2Fetch
        .mockRejectedValueOnce(Object.assign(new Error('서버 에러'), { status: 500, code: 'INTERNAL' }))
        .mockResolvedValueOnce({ waybills: [{ tracking_number: '12345678', carrier_code: 'CJ', boxes: 1 }] })
        .mockResolvedValueOnce({ waybills: [{ tracking_number: '87654321', carrier_code: 'CJ', boxes: 1 }] });

      render(<WaybillModal isOpen={true} onClose={() => {}} shipment={dummyShipment} />);

      // '직접 입력' 탭으로 이동
      fireEvent.click(screen.getByRole('button', { name: '직접 입력' }));

      const input = screen.getByPlaceholderText('운송장 번호 입력 (바코드 스캔 지원)');
      fireEvent.change(input, { target: { value: '12345678' } });

      const submitBtn = screen.getByRole('button', { name: '운송장 추가' });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(v2Fetch).toHaveBeenCalledTimes(1);
      });

      // 실패 후 동일 폼에서 다시 제출
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(v2Fetch).toHaveBeenCalledTimes(2);
      });

      const key1 = v2Fetch.mock.calls[0][1]?.headers?.['Idempotency-Key'];
      const key2 = v2Fetch.mock.calls[1][1]?.headers?.['Idempotency-Key'];

      expect(key1).toBeTruthy();
      expect(key1).toMatch(UUID_REGEX);
      expect(key1).toBe(key2);

      // 성공 후 새로운 운송장 번호 입력 및 제출
      fireEvent.change(input, { target: { value: '87654321' } });
      fireEvent.click(submitBtn);

      await waitFor(() => {
        expect(v2Fetch).toHaveBeenCalledTimes(3);
      });

      const key3 = v2Fetch.mock.calls[2][1]?.headers?.['Idempotency-Key'];
      expect(key3).toBeTruthy();
      expect(key3).not.toBe(key1);
    });
  });

  describe('3. useShipmentCreator hook dependency safeguard', () => {
    it('(d) t 또는 appUser 레퍼런스가 새로 생성되어도 조회 fetch(v2List) 호출 수가 늘어나지 않는다', async () => {
      v2List.mockResolvedValue({ rows: [] });

      const { rerender } = renderHook(() => useShipmentCreator());

      await waitFor(() => {
        // mount 시 sales-orders, locations 총 2회 호출
        expect(v2List).toHaveBeenCalledTimes(2);
      });

      // 언어 컨텍스트가 재평가되어 t 함수 레퍼런스가 새로 바뀜
      currentT = (k: string) => `[${k}]`;
      // 사용자 객체 레퍼런스도 새로 바뀜 (동일 내용)
      currentUser = { uid: 'u1', role: 'admin', company_code: 'COMP_A', branch: 'HQ' };

      rerender();

      // tRef 및 appUser 스칼라 의존성 최적화 덕분에 불필요한 fetch 재호출이 발생하지 않아야 함
      expect(v2List).toHaveBeenCalledTimes(2);
    });
  });
});
