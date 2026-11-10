// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { QmsQueueTab } from '../tabs/QmsQueueTab';
import { QmsInspectionEntryModal } from '../modals/QmsInspectionEntryModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'user-1', role: 'admin', company_code: 'COMP-A' },
  }),
}));

vi.mock('@/components/common/confirm/useConfirm', () => ({
  useConfirm: () => () => Promise.resolve(true),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('QMS Inspection Entry UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.fetch = fetchMock as any;
    global.fetch = fetchMock as any;
    (globalThis as any).fetch = fetchMock as any;
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('QmsQueueTab loads pending inspections via v2 and handles selection', async () => {
    const onSelect = vi.fn();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      if (url.startsWith('/api/v2/r/quality-inspections')) {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
        }
        if (companyId !== 'COMP-A') {
          return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 403 });
        }
        return jsonResponse({
          rows: [
            {
              id: 'insp-1',
              document_no: 'QI-20261110-0001',
              source_type: 'PO',
              source_id: 'src-1',
              quality_spec_id: 'spec-1',
              lot_id: 'LOT-999',
              status: 'PLANNED',
              created_at: '2026-11-10T10:00:00Z',
            },
          ],
        });
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    render(<QmsQueueTab onSelectInspection={onSelect} />);

    await waitFor(() => {
      expect(screen.getByText('QI-20261110-0001')).toBeDefined();
    });
    expect(screen.getByText('LOT-999')).toBeDefined();

    const inspectBtn = screen.getByText('검사하기');
    fireEvent.click(inspectBtn);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'insp-1', document_no: 'QI-20261110-0001' })
    );
  });

  it('QmsInspectionEntryModal loads spec and executes inspection via v2', async () => {
    const onCompleted = vi.fn();
    const onClose = vi.fn();

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      if (url.startsWith('/api/v2/r/quality-specs')) {
        if (method !== 'GET') return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
        if (companyId !== 'COMP-A') return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 403 });
        return jsonResponse({
          rows: [
            {
              id: 'spec-1',
              version: 1,
              aql_level: 'II',
              aql_value: '1.0',
              sampling_plan: { type: 'NORMAL', level: 'II', aql: '1.0' },
              items: [
                { item_no: 1, name: '외관 검사', type: 'PASS_FAIL', critical: true },
                { item_no: 2, name: '치수 검사', type: 'NUMERIC', lower: 10, upper: 20, unit: 'mm' },
              ],
            },
          ],
        });
      }

      if (url.startsWith('/api/v2/qms/inspections/insp-1/execute')) {
        if (method !== 'POST') return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
        if (companyId !== 'COMP-A') return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 403 });
        if (!headers.get('Idempotency-Key')) return new Response(JSON.stringify({ error: 'MISSING_IDEM_KEY' }), { status: 400 });

        return jsonResponse({
          judgment: 'PASS',
          status: 'PASSED',
          defect_count: 0,
        });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    const mockInspection = {
      id: 'insp-1',
      document_no: 'QI-20261110-0001',
      quality_spec_id: 'spec-1',
      lot_size: 10,
      lot: { lot_number: 'LOT-999' },
      item: { item_name: '테스트 부품', sku_code: 'SKU-TEST-01' },
    };

    render(
      <QmsInspectionEntryModal
        isOpen={true}
        onClose={onClose}
        inspection={mockInspection}
        onCompleted={onCompleted}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/외관 검사/)).toBeDefined();
    });

    const submitBtn = screen.getByText('판정 확정 및 전송');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('품질 검사 합격 완료 (PASS)')).toBeDefined();
    });
    expect(onCompleted).toHaveBeenCalled();
  });
});
