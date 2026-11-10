import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, renderHook, act } from '@testing-library/react';
import RoutingContent from '@/app/[lang]/production/routing/components/RoutingContent';
import { useBypassRouting } from '@/hooks/useBypassRouting';
import { useShadowTracker } from '@/hooks/useShadowTracker';
import { setAuthProviderForTest } from '@/lib/v2/auth';

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'test-user-1',
      company_code: 'COMP_A',
      company_id: 'COMP_A',
      role: 'admin',
      permissions: { canWriteProduction: true },
    },
  }),
}));

vi.mock('@/utils/permissions/clientPermissions', () => ({
  hasPermission: () => true,
}));

function setupStrictMockFetch() {
  return vi.fn(async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input.url;
    const method = (init?.method || 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const companyId = headers.get('x-company-id');

    if (companyId !== 'COMP_A') {
      return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 400 });
    }

    if (url.startsWith('/api/v2/r/routings') && method === 'GET') {
      return new Response(JSON.stringify({
        rows: [{ id: 'routing-1', code: 'RT-100', revision: '1', status: 'ACTIVE' }],
      }), { status: 200 });
    }

    if (url.startsWith('/api/v2/r/routing-operations') && method === 'GET') {
      return new Response(JSON.stringify({
        rows: [{
          id: 'op-1',
          routing_id: 'routing-1',
          sequence_no: 1,
          operation_code: 'CNC가공',
          total_qty: 100,
          completed_qty: 40,
          scrap_qty: 2,
          rework_qty: 1,
          status: 'IN_PROGRESS',
        }],
      }), { status: 200 });
    }

    if (url.startsWith('/api/v2/production/outputs') && method === 'POST') {
      const body = JSON.parse(init?.body || '{}');
      if (!body.production_order_id || !body.action) {
        return new Response(JSON.stringify({ error: 'INVALID_PAYLOAD' }), { status: 400 });
      }
      return new Response(JSON.stringify({
        status: 'SUCCESS',
        good_quantity: body.quantity,
      }), { status: 200 });
    }

    if (url.includes('/transition') && method === 'POST') {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }

    if (url.startsWith('/api/v2/r/production-orders') && method === 'GET') {
      return new Response(JSON.stringify({
        rows: [{
          id: 'order-1',
          document_no: 'PRD-2026-001',
          item_id: 'item-1',
          planned_quantity: '500',
          status: 'IN_PROGRESS',
        }],
      }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
  });
}

describe('Production Routing & Shadow Tracker UI Integration Tests', () => {
  let restoreAuth: (() => void) | null = null;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
    global.fetch = setupStrictMockFetch();
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
    global.fetch = originalFetch;
  });

  it('1. loads routing operations from v2 endpoint and renders station information', async () => {
    render(<RoutingContent />);
    expect(screen.getByText('공정 데이터를 불러오는 중...')).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('CNC가공')).toBeDefined();
      expect(screen.getByText(/RT-100/)).toBeDefined();
    });
  });

  it('2. opens work result modal and records output via /api/v2/production/outputs', async () => {
    render(<RoutingContent />);
    await waitFor(() => {
      expect(screen.getByText('CNC가공')).toBeDefined();
    });

    const workBtn = screen.getByRole('button', { name: /작업 실적 및 불량 등록/ });
    fireEvent.click(workBtn);

    await waitFor(() => {
      expect(screen.getByText(/\[CNC가공\] 작업 실적 등록/)).toBeDefined();
    });

    const submitBtn = screen.getByRole('button', { name: /실적 확정 저장/ });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.queryByText(/\[CNC가공\] 작업 실적 등록/)).toBeNull();
    });
  });

  it('3. routes bypass request via /api/v2/r/routings/:id/transition', async () => {
    const { result } = renderHook(() => useBypassRouting());

    let res: any;
    await act(async () => {
      res = await result.current.handleBypassRequest({
        work_order_id: 'op-1',
        reason_code: 'MACHINE_ERROR',
        worker_id: 'W001',
        worker_pin: '1234',
        manager_id: 'M001',
        manager_pin: '5678',
        comments: '테스트 우회',
      });
    });

    expect(res.success).toBe(true);
  });

  it('4. loads production orders from /api/v2/r/production-orders in useShadowTracker', async () => {
    const { result } = renderHook(() => useShadowTracker());

    await waitFor(() => {
      expect(result.current.erpDb.length).toBe(1);
      expect(result.current.erpDb[0].processId).toBe('PRD-2026-001');
      expect(result.current.erpDb[0].quantity).toBe(500);
    });
  });
});
