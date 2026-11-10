// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import BomPageClient, { BomItem } from '@/app/[lang]/production/bom/components/BomPageClient';
import EcoRequestModal from '../EcoRequestModal';
import EcoDetailModal from '../EcoDetailModal';
import DrawingPreviewModal from '../DrawingPreviewModal';
import { EcoDoc, DrawingDoc } from '@/lib/production/ecos/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', company_code: '11111111-1111-4111-8111-111111111111', role: 'admin' },
    currentViewBranchId: null,
  }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('BOM & ECO UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  const companyId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  const mockBom: BomItem = {
    id: 'bom-001',
    product_name: '스마트 센서 모듈',
    product_code: 'ITEM-SENSOR',
    unit: 'EA',
    current_rev: 'A',
    materials: [{ name: 'PCB 기판', qty: 1, unit: 'EA', sku_code: 'MAT-PCB' }],
  };

  it('renders BomPageClient and loads v2 ECOs and drawing revisions', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const reqHeaders = new Headers(init?.headers);
      if (reqHeaders.get('x-company-id') !== companyId) {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 403);
      }
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/r/boms')) {
        return jsonResponse({
          rows: [{ id: 'bom-001', item_id: 'ITEM-SENSOR', revision: 'A', valid_from: '2026-01-01', status: 'APPROVED' }],
        });
      }
      if (url.includes('/api/v2/r/engineering-change-orders')) {
        return jsonResponse({
          rows: [{ id: 'eco-001', document_no: 'ECO-2026-001', title: '센서 칩셋 변경', effective_on: '2026-11-20', status: 'DRAFT' }],
        });
      }
      if (url.includes('/api/v2/r/drawing-revisions')) {
        return jsonResponse({
          rows: [{ id: 'dwg-001', item_id: 'ITEM-SENSOR', drawing_no: 'DWG-SENSOR-A', revision: 'A', file_object_id: 'file-001', status: 'ACTIVE' }],
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<BomPageClient initialBoms={[mockBom]} />);
    expect(screen.getByText('스마트 센서 모듈')).toBeDefined();
    await waitFor(() => {
      expect(screen.getByText('센서 칩셋 변경')).toBeDefined();
    });
  });

  it('submits EcoRequestModal via POST /api/v2/production/eco with action create', async () => {
    let capturedBody: any = null;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const reqHeaders = new Headers(init?.headers);
      if (reqHeaders.get('x-company-id') !== companyId) {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 403);
      }
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/production/eco')) {
        expect(init?.method).toBe('POST');
        capturedBody = JSON.parse(String(init?.body));
        return jsonResponse({ id: 'eco-created-01', status: 'DRAFT', success: true });
      }
      return jsonResponse({});
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();
    render(<EcoRequestModal isOpen={true} onClose={onClose} bom={mockBom} onSuccess={onSuccess} />);

    fireEvent.change(screen.getByPlaceholderText(/예: 브래킷 두께/), { target: { value: '저항 규격 변경' } });
    fireEvent.change(screen.getByPlaceholderText(/설계 변경의 구체적인 이유/), { target: { value: '부품 단종으로 인한 대체' } });

    fireEvent.click(screen.getByText('ECO 요청 등록'));
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
      expect(capturedBody.action).toBe('create');
      expect(capturedBody.title).toBe('저항 규격 변경');
    });
  });

  it('handles approval action in EcoDetailModal via POST /api/v2/production/eco', async () => {
    let capturedAction = '';
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const reqHeaders = new Headers(init?.headers);
      if (reqHeaders.get('x-company-id') !== companyId) {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 403);
      }
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/production/eco')) {
        expect(init?.method).toBe('POST');
        const b = JSON.parse(String(init?.body));
        capturedAction = b.action;
        return jsonResponse({ success: true });
      }
      return jsonResponse({});
    });

    const eco: EcoDoc = {
      id: 'eco-001',
      no: 'ECO-2026-001',
      title: '센서 칩셋 변경',
      bom_id: 'bom-001',
      item_ids: ['ITEM-SENSOR'],
      reason: '성능 향상',
      from_rev: 'A',
      to_rev: 'B',
      effective_date: '2026-11-20',
      impact: { open_orders: [], stock_qty: 0, open_pos: [], summary: { openOrderCount: 0, totalStockQty: 0, openPoCount: 0, affectedParentCount: 0 } },
      approval_doc_id: null,
      status: 'DRAFT',
      new_materials: [],
    };

    const onRefresh = vi.fn();
    const onClose = vi.fn();
    render(<EcoDetailModal isOpen={true} onClose={onClose} eco={eco} onRefresh={onRefresh} />);

    fireEvent.click(screen.getByText('결재 상신'));
    await waitFor(() => {
      expect(capturedAction).toBe('review');
      expect(onRefresh).toHaveBeenCalled();
    });
  });

  it('renders DrawingPreviewModal with v2 file download url', () => {
    const drawing: DrawingDoc = {
      id: 'dwg-01',
      item_id: 'ITEM-SENSOR',
      rev: 'A',
      file: { id: 'file-001', name: 'sensor_drawing.pdf' },
      file_object_id: 'file-001',
      status: 'ACTIVE',
    };
    render(<DrawingPreviewModal isOpen={true} onClose={() => {}} drawing={drawing} />);
    const downloadLink = screen.getByText('다운로드').closest('a');
    expect(downloadLink?.getAttribute('href')).toBe('/api/v2/files/file-001/download');
  });
});
