// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, act, renderHook, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { useEdiOutbound } from '@/hooks/scm/useEdiOutbound';
import EdiOutboundTable from '../EdiOutboundTable';
import EdiFailedTable from '../EdiFailedTable';
import EdiDocumentDetail from '../EdiDocumentDetail';
import type { EdiDocumentItem } from '../ediOutbound.logic';
import type { EdiPartner } from '../ediPartner.logic';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u-1', role: 'admin', company_code: 'COMP_TEST', company_id: '00000000-0000-0000-0000-000000000001' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

describe('EDI Outbound UI & Hook (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  const mockPartner: EdiPartner = {
    partner_id: 'partner-1', client_id: 'client-1', client_name: '테스트 파트너',
    sender_id: 'PARTNER_SENDER', receiver_id: 'MY_RECEIVER', transport: 'SFTP',
    format: 'X12_004010', require_lot: false, status: 'LIVE', rev: 1,
  };

  const sampleDoc: EdiDocumentItem = {
    doc_id: 'doc-1', partner_id: 'partner-1', direction: 'OUT', doc_type: 'EDI_856',
    status: 'FAILED', po_number: 'PO-2026-001', control_no: 'ISA 1001 / ST 2001',
    created_at: '2026-11-10T12:00:00Z', attempts: 1, last_error_code: 'TIMEOUT',
    shipment_no: 'SHP-001', row_version: 1,
  } as any;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || (typeof input !== 'string' ? (input as Request).method : 'GET')).toUpperCase();
      const headers = new Headers(init?.headers || (typeof input !== 'string' ? (input as Request).headers : undefined));
      const companyId = headers.get('x-company-id');
      if (!companyId) return jsonResponse({ error: 'x-company-id header missing' }, 400);

      if (url.startsWith('/api/v2/edi/documents/') && url.endsWith('/send')) {
        if (method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);
        return jsonResponse({ ok: true, status: 'SENT', attempts: 2, mock: false }, 200);
      }

      if (url.startsWith('/api/v2/r/edi-documents')) {
        if (method !== 'GET') return jsonResponse({ error: 'Method not allowed' }, 405);
        const item = {
          id: 'doc-1', edi_partner_id: 'partner-1', direction: 'OUT', message_type: 'EDI_856',
          partner_message_id: 'ASN-001', schema_version: '1.0', status: 'FAILED',
          created_at: '2026-11-10T12:00:00Z', row_version: 1, attempt_count: 1,
        };
        if (url.includes('/api/v2/r/edi-documents/doc-1')) return jsonResponse(item, 200);
        return jsonResponse({ rows: [item], offset: 0, limit: 50 }, 200);
      }
      return jsonResponse({ error: `Not Found: ${url}` }, 404);
    });
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should send outbound EDI document via /api/v2/edi/documents/[id]/send and update status', async () => {
    const { result } = renderHook(() => useEdiOutbound('doc-1'));
    await act(async () => { await result.current.loadDocument('doc-1'); });
    let sendRes: any;
    await act(async () => { sendRes = await result.current.send('doc-1'); });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.status).toBe('SENT');
  });

  it('renders EdiOutboundTable and handles item selection', () => {
    const onSelectDoc = vi.fn();
    render(<EdiOutboundTable documents={[sampleDoc]} partners={[mockPartner]} onSelectDoc={onSelectDoc} />);
    expect(screen.getAllByText('SHP-001').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByText('SHP-001')[0]);
    expect(onSelectDoc).toHaveBeenCalledWith('doc-1');
  });

  it('renders EdiFailedTable and triggers resend action', () => {
    const onSend = vi.fn().mockResolvedValue({ status: 200, body: { status: 'SENT' } });
    render(<EdiFailedTable documents={[sampleDoc]} partners={[mockPartner]} onSelectDoc={vi.fn()} onSend={onSend} />);
    const resendButtons = screen.getAllByText('다시 보내기');
    expect(resendButtons.length).toBeGreaterThan(0);
    fireEvent.click(resendButtons[0]);
    expect(onSend).toHaveBeenCalledWith('doc-1');
  });

  it('renders EdiDocumentDetail and executes send with modal', async () => {
    const onSend = vi.fn().mockResolvedValue({ ok: true, status: 200, body: { status: 'SENT' } });
    render(
      <EdiDocumentDetail
        doc={sampleDoc} partner={mockPartner} onBack={vi.fn()} onSend={onSend}
        onPortalExport={vi.fn().mockResolvedValue({ ok: true })} onPortalDone={vi.fn().mockResolvedValue({ ok: true })}
        onDownloadRaw={vi.fn().mockResolvedValue({ ok: true })} onDeleteRaw={vi.fn().mockResolvedValue({ ok: true })}
      />
    );
    await act(async () => { fireEvent.click(screen.getByText('다시 보내기')); });
    expect(onSend).toHaveBeenCalledWith('doc-1');
  });
});
