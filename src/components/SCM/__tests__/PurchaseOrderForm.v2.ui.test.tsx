// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PurchaseOrderForm from '../PurchaseOrderForm';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
    formatCurrency: (v: number) => `${v}원`,
    lang: 'ko',
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'user-001',
      user_name: '기안자',
      rank: '사원',
      branch: '본사',
      company_code: 'COMP_TEST',
    },
  }),
  RankWeight: { 사원: 10, 대리: 20, 과장: 30, 차장: 40, 부장: 50, 대표: 100 },
}));

vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: async () => 'mock-token',
  getAccessSession: async () => ({ user_id: 'u-test', token: 'mock-token', expires_at: Date.now() + 3600000 }),
  assertCurrentSession: async () => undefined,
  expireAccessSession: async () => undefined,
  refreshAccessSession: async () => null,
}));

describe('PurchaseOrderForm v2 UI Connection', () => {
  const mockSuppliers = [
    { id: 'sup-100', client_name: '테스트 납품처' },
  ];

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should load staff from /api/v2/hr/employees and create purchase order via /api/v2/d/purchase-orders', async () => {
    let staffFetchUrl = '';
    let createPoRes: any = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/v2/hr/employees')) {
        staffFetchUrl = '/api/v2/hr/employees';
        return new Response(
          JSON.stringify({
            rows: [
              { id: 'emp-200', name: '김부장', rank: '부장', branch: '본사' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/v2/d/purchase-orders') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        createPoRes = {
          status: 201,
          body: {
            header: {
              id: 'po-uuid-001',
              po_number: 'PO-20261110-0001',
              document_no: 'PO-20261110-0001',
              supplier_id: body.header?.supplier_id,
            },
            lines: body.lines || [],
          },
        };
        return new Response(JSON.stringify(createPoRes.body), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    vi.stubGlobal('fetch', fetchMock);

    render(
      <PurchaseOrderForm
        suppliers={mockSuppliers}
        onClose={vi.fn()}
      />
    );

    // 단언 1: 직원 목록 조회가 /api/v2/hr/employees 엔드포인트로 발생해야 함
    await waitFor(() => {
      expect(staffFetchUrl).toBe('/api/v2/hr/employees');
    });

    // 폼 입력 및 발주 제출
    fireEvent.change(screen.getByLabelText(/납품 공급처/i), {
      target: { value: 'sup-100' },
    });
    fireEvent.change(screen.getByLabelText(/발주 요구 기한/i), {
      target: { value: '2026-11-20' },
    });
    fireEvent.change(screen.getByPlaceholderText(/자재명 입력/i), {
      target: { value: '표준 볼트' },
    });
    fireEvent.change(screen.getByPlaceholderText(/SKU 코드/i), {
      target: { value: 'SKU-BOLT-01' },
    });

    const submitBtn = screen.getByRole('button', { name: /발주 기안서 결재 상신/i });
    fireEvent.click(submitBtn);

    // 단언 2, 3, 4: POST /api/v2/d/purchase-orders 응답 및 헤더/라인 검증
    await waitFor(() => {
      expect(createPoRes).not.toBeNull();
      expect(createPoRes.status).toBe(201);
      expect(createPoRes.body.header.po_number).toMatch(/^PO-/);
      expect(createPoRes.body.lines.length).toBeGreaterThan(0);
    });
  });
});
