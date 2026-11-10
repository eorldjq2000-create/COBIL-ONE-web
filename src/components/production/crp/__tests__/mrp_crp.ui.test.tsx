// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import CrpContainer from '../CrpContainer';
import MrpRunsHistory from '@/app/[lang]/production/mrp/components/MrpRunsHistory';
import MrpCreateProductionOrderButton from '@/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => (k === 'mrp.createProductionOrder' ? '생산지시 생성' : k),
    lang: 'KO', language: 'ko',
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01', branch: 'b1' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/utils/permissions', () => ({
  hasPermission: () => true,
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

describe('MRP and CRP UI v2 Integration', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('CrpContainer loads v2 crp-loads/mrp-runs and triggers POST /api/v2/engines/crp/run with valid headers', async () => {
    let crpRunCalled = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      const method = (init?.method || 'GET').toUpperCase();

      if (companyId !== 'COMP_01') {
        return jsonResponse({ error: 'INVALID_COMPANY_HEADER' }, 400);
      }

      if (url.includes('/api/v2/r/crp-loads') && method === 'GET') {
        return jsonResponse({
          rows: [
            {
              id: 'load-1', crp_run_id: '11111111-1111-4111-8111-111111111111',
              work_center_id: 'WC-01', bucket_date: '2026-11-10',
              capacity_minutes: '480', load_minutes: '240',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/mrp-runs') && method === 'GET') {
        return jsonResponse({
          rows: [{ id: '11111111-1111-4111-8111-111111111111' }],
        });
      }
      if (url.includes('/api/v2/engines/crp/run') && method === 'POST') {
        crpRunCalled = true;
        const body = JSON.parse(String(init?.body || '{}'));
        if (body.mrp_run_id !== '11111111-1111-4111-8111-111111111111') {
          return jsonResponse({ error: 'INVALID_MRP_RUN_ID' }, 400);
        }
        return jsonResponse({ success: true, crp_run_id: 'crp-1' });
      }
      return jsonResponse({ error: 'UNKNOWN_PATH' }, 404);
    });

    render(<CrpContainer />);

    await waitFor(() => {
      expect(screen.getByText('WC-01')).toBeDefined();
    });

    const calcButton = screen.getByRole('button', { name: '계산' });
    fireEvent.click(calcButton);

    await waitFor(() => {
      expect(crpRunCalled).toBe(true);
    });
  });

  it('MrpRunsHistory loads list from /api/v2/engines/mrp and detail on click with x-company-id', async () => {
    const onLoadRun = vi.fn();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP_01') {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 400);
      }
      if (url.endsWith('/api/v2/engines/mrp')) {
        return jsonResponse({
          runs: [
            {
              id: 'run-uuid-1', mps_plan_id: 'PROD-A', requirement_count: 5,
              horizon_end: '2026-11-20', total_estimated_cost_krw: '150000',
              basis_at: '2026-11-10T09:00:00+09:00',
            },
          ],
        });
      }
      if (url.includes('/api/v2/engines/mrp/run-uuid-1')) {
        return jsonResponse({
          run: { id: 'run-uuid-1', mps_plan_id: 'PROD-A', requirement_count: 5, total_estimated_cost_krw: '150000' },
          requirements: [
            {
              id: 'req-1', item_id: 'ITEM-X', gross_quantity: '10', net_quantity: '10',
              available_quantity: '0', scheduled_receipt_quantity: '0', safety_stock_quantity: '0',
              order_quantity: '10', unit_cost_krw: '15000', estimated_cost_krw: '150000',
            },
          ],
        });
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<MrpRunsHistory onLoadRun={onLoadRun} />);

    await waitFor(() => {
      expect(screen.getByText('PROD-A')).toBeDefined();
    });

    fireEvent.click(screen.getByText('PROD-A'));

    await waitFor(() => {
      expect(onLoadRun).toHaveBeenCalledWith(
        expect.objectContaining({ runId: 'run-uuid-1', productId: 'PROD-A', materials: expect.any(Array) })
      );
    });
  });

  it('MrpCreateProductionOrderButton calls POST /api/v2/r/production-orders with x-company-id', async () => {
    let orderCreated = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP_01') {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 400);
      }
      if (url.includes('/api/v2/r/production-orders') && (init?.method || '').toUpperCase() === 'POST') {
        orderCreated = true;
        const body = JSON.parse(String(init?.body || '{}'));
        expect(body.planned_quantity).toBe('100');
        expect(body.due_date).toBe('2026-11-30');
        return jsonResponse({ id: 'po-1', document_no: 'PRD-2026-001' }, 201);
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(
      <MrpCreateProductionOrderButton
        bomId="bom-uuid-1"
        quantity={100}
        dueDate="2026-11-30"
        runId="run-1"
      />
    );

    const button = screen.getByRole('button', { name: /생산지시 생성/ });
    fireEvent.click(button);

    await waitFor(() => {
      expect(orderCreated).toBe(true);
    });
  });
});
