// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { MonthlyActualTab } from '@/components/costing/MonthlyActualTab';
import { CostSettingsTab } from '@/components/costing/CostSettingsTab';
import { SubcontractIssueModal } from '../subcontract/SubcontractIssueModal';
import { SubcontractReceiveModal } from '../subcontract/SubcontractReceiveModal';
import { SubcontractSettleModal } from '../subcontract/SubcontractSettleModal';

expect.extend({
  toBeInTheDocument(received) {
    const pass = received !== null && received !== undefined &&
      (received.ownerDocument ? received.ownerDocument.body.contains(received) : true);
    return { pass, message: () => `expected element ${pass ? 'not ' : ''}to be in document` };
  },
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', company_code: 'COMP-A' } }),
}));
const tMock = (k: string) => k;
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: tMock }),
}));
vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="portal-root">{children}</div>,
}));

describe('Production Costing & Subcontract UI Tests (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  const mockOrder = {
    id: 'a0000000-0000-0000-0000-000000000001',
    document_no: 'SCO-TEST-001',
    subcontractor_id: 'b0000000-0000-0000-0000-000000000001',
    subcontractor_name: '대한정밀',
    order_date: '2026-11-10',
    status: 'ISSUED' as const,
    row_version: '1',
  };

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.fetch = fetchMock as any;
    global.fetch = fetchMock as any;

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      if (url.startsWith('/api/v2/production/subcontract')) {
        if (method !== 'POST') return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 400 });
        if (companyId !== 'COMP-A') return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 400 });
        return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url === '/api/v2/engines/costing/run') {
        if (method !== 'POST') return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 400 });
        if (companyId !== 'COMP-A') return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 400 });
        return new Response(JSON.stringify({ id: 'run-1' }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.startsWith('/api/v2/engines/costing?month=')) {
        if (method !== 'GET') return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 400 });
        if (companyId !== 'COMP-A') return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 400 });
        return new Response(JSON.stringify({
          rows: [{ id: 'run-1', document_no: 'CR-202610-01', status: 'COMPLETED', total_actual_cost_krw: '1000', total_standard_cost_krw: '800', total_variance_krw: '200' }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.startsWith('/api/v2/engines/costing/')) {
        if (method !== 'GET') return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 400 });
        if (companyId !== 'COMP-A') return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 400 });
        return new Response(JSON.stringify({
          run: { id: 'run-1', document_no: 'CR-202610-01', status: 'COMPLETED', total_actual_cost_krw: '1000', total_standard_cost_krw: '800', total_variance_krw: '200' },
          components: [{ id: 'c-1', item_id: null, component_type: 'MATERIAL', amount_krw: '1000', standard_amount_krw: '800', variance_amount_krw: '200' }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/v2/r/items')) {
        return new Response(JSON.stringify({ rows: [], limit: 50, offset: 0 }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 400 });
    });
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('MonthlyActualTab executes costing run and displays actual summary', async () => {
    render(<MonthlyActualTab />);
    await waitFor(() => {
      expect(screen.getByText('CR-202610-01')).toBeInTheDocument();
    });
    const runBtn = screen.getByRole('button', { name: '계산' });
    fireEvent.click(runBtn);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/costing/run', expect.anything());
    });
  });

  it('CostSettingsTab submits form and displays preparing info toast', async () => {
    const { toast } = await import('sonner');
    render(<CostSettingsTab />);
    const submitBtn = screen.getByRole('button', { name: '설정 저장' });
    fireEvent.click(submitBtn);
    expect(toast.info).toHaveBeenCalled();
  });

  it('SubcontractIssueModal connects to /api/v2/production/subcontract on issue', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();
    render(<SubcontractIssueModal isOpen order={mockOrder} onClose={handleClose} onSuccess={handleSuccess} />);
    expect(screen.getByText('SCO-TEST-001 (대한정밀)')).toBeInTheDocument();
    const submitBtn = screen.getByRole('button', { name: /출고 처리/ });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/v2/production/subcontract', expect.objectContaining({
        method: 'POST',
      }));
      expect(handleSuccess).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  it('SubcontractReceiveModal connects to /api/v2/production/subcontract on receive', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();
    render(<SubcontractReceiveModal isOpen order={mockOrder} onClose={handleClose} onSuccess={handleSuccess} />);
    expect(screen.getByText('SCO-TEST-001 (대한정밀)')).toBeInTheDocument();
    const submitBtn = screen.getByRole('button', { name: /입고 확인/ });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/v2/production/subcontract', expect.objectContaining({
        method: 'POST',
      }));
      expect(handleSuccess).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  it('SubcontractSettleModal connects to /api/v2/production/subcontract on settle', async () => {
    const handleSuccess = vi.fn();
    const handleClose = vi.fn();
    render(<SubcontractSettleModal isOpen order={mockOrder} onClose={handleClose} onSuccess={handleSuccess} />);
    expect(screen.getByText('SCO-TEST-001')).toBeInTheDocument();
    const submitBtn = screen.getByRole('button', { name: /정산 확정/ });
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/v2/production/subcontract', expect.objectContaining({
        method: 'POST',
      }));
      expect(handleSuccess).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });
});
