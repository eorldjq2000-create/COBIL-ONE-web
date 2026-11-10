// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { fetchProductionData } from '@/hooks/production/fetchProductionData';
import { useProductionOrderActions } from '@/hooks/production/orders/useProductionOrderActions';
import type { AppUser } from '@/contexts/AuthContext';

describe('production_orders v2 integration', () => {
  const mockFetch = vi.fn();
  const testCompanyCode = 'COMP-TEST';

  const mockAppUser: AppUser = {
    uid: 'user-prod-1',
    user_name: '생산관리자',
    company_code: testCompanyCode,
    role: 'admin',
    rank: '과장',
    branch: 'HQ',
  } as AppUser;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      const method = (init?.method || 'GET').toUpperCase();

      // Guard: 목은 x-company-id 헤더가 맞을 때만 유효한 응답을 반환
      if (headers['x-company-id'] !== testCompanyCode) {
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: 'UNAUTHORIZED_COMPANY' }),
        };
      }

      if (url.includes('/api/v2/production/overview') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            summary: {
              planned_quantity: '100',
              good_quantity: '80',
              byproduct_quantity: '0',
              scrap_quantity: '5',
              actual_cost_krw: '500000',
              wip_cost_krw: '100000',
            },
            basis: { timezone: 'Asia/Seoul' },
          }),
        };
      }

      if (url.includes('/api/v2/r/warehouses') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rows: [{ id: 'wh-1', name: '본사창고', branch_id: 'HQ' }],
          }),
        };
      }

      if (url.includes('/api/v2/r/boms') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rows: [{ id: 'bom-1', product_name: '완제품A' }],
          }),
        };
      }

      if (url.includes('/api/v2/r/production-orders') && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            rows: [
              {
                id: 'po-1',
                document_no: 'PO-2026-001',
                product_name: '완제품A',
                planned_quantity: 100,
                status: 'IN_PROGRESS',
                warehouse_id: 'wh-1',
                row_version: 1,
              },
            ],
          }),
        };
      }

      if (url.includes('/api/v2/production/po-1/complete') && method === 'POST') {
        const body = init?.body ? JSON.parse(init.body as string) : {};
        if (body.row_version === undefined || !body.completed_on) {
          return {
            ok: false,
            status: 400,
            json: async () => ({ error: 'INVALID_INPUT' }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'COMPLETED', order_id: 'po-1' }),
        };
      }

      return {
        ok: false,
        status: 404,
        json: async () => ({ error: 'NOT_FOUND' }),
      };
    });

    vi.stubGlobal('fetch', mockFetch);
    window.fetch = mockFetch as any;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should load orders from /api/v2/production/overview and complete production order via v2', async () => {
    const data = await fetchProductionData({
      appUser: mockAppUser,
      currentViewBranchId: 'HQ',
      targetMonth: '2026-11',
      apiFetch: mockFetch as any,
    });

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/production/overview'),
      expect.anything()
    );

    const loadAllMock = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      useProductionOrderActions({
        appUser: mockAppUser,
        boms: data?.boms || [],
        warehouses: data?.warehouses || [],
        apiFetch: mockFetch,
        loadAll: loadAllMock,
        orderForm: { bom_id: '', bom_name: '', qty: '', planned_date: '', warehouse_id: '', memo: '' },
        setOrderForm: vi.fn(),
        setShowOrderForm: vi.fn(),
        setShowOrderMoveModal: vi.fn(),
        orderIdempotencyKey: 'test-key',
      })
    );

    let completeRes: any;
    await act(async () => {
      completeRes = await result.current.handleProductionComplete('po-1', 95, 5);
    });

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.status).toBe('COMPLETED');
  });
});
