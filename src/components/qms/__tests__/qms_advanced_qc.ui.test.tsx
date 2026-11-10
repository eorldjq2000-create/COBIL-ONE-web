// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import QcContent from '@/app/[lang]/production/qc/components/QcContent';
import { QmsSpcTab } from '@/components/qms/tabs/QmsSpcTab';

expect.extend({
  toBeInTheDocument(received: any) {
    const pass = received != null && (received.ownerDocument?.body.contains(received) ?? false);
    return {
      pass,
      message: () => `expected element ${pass ? 'not ' : ''}to be in the document`,
    };
  },
});

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { company_code: 'COMP-A' } }),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  ReferenceLine: () => null,
  Tooltip: () => null,
}));

describe('QMS Advanced QC & Vision Feedback UI (Bundle 7: Q-U7)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should submit vision feedback via /api/v2/r/ai-feedbacks and render SPC charts', async () => {
    let feedbackRes: Response | undefined;
    let qcOrdersRes: Response | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : {}));
      const companyId = headers.get('x-company-id');

      if (companyId !== 'COMP-A') {
        return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 401 });
      }

      if (url.includes('/api/v2/r/ai-feedbacks') && method === 'POST') {
        feedbackRes = new Response(
          JSON.stringify({ row: { id: 'fb-uuid-1', interaction_id: 'ord-1', rating: 1 } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
        return feedbackRes.clone();
      }

      if (url.includes('/api/v2/r/production-orders')) {
        qcOrdersRes = new Response(
          JSON.stringify({
            rows: [
              {
                id: 'ord-1',
                document_no: 'PO-2026-999',
                item_id: 'item-10',
                bom_name: '정밀 센서 모듈',
                qty: 100,
                unit: 'EA',
                status: 'COMPLETED',
                ai_prediction: 'OK',
                qc_status: null,
              },
            ],
            limit: 50,
            offset: 0,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
        return qcOrdersRes.clone();
      }

      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{ id: 'item-10', name: '정밀 센서 모듈' }],
          limit: 50,
          offset: 0,
        });
      }

      if (url.includes('/api/v2/r/quality-specs')) {
        return jsonResponse({
          rows: [{ id: 'spec-1', item_id: 'item-10', revision: 'REV-A' }],
          limit: 50,
          offset: 0,
        });
      }

      return jsonResponse({ rows: [], limit: 50, offset: 0 });
    });

    await act(async () => {
      render(
        <div>
          <QcContent isEmbedded />
          <QmsSpcTab />
        </div>
      );
    });

    await waitFor(() => {
      expect(screen.getByText('PO-2026-999')).toBeTruthy();
    });

    // AI 비전 판정 교정 버튼 클릭 (OK -> NG)
    const correctBtn = screen.getByRole('button', { name: /교정/ });
    expect(correctBtn).toBeTruthy();

    await act(async () => {
      fireEvent.click(correctBtn);
    });

    await waitFor(() => {
      expect(feedbackRes).toBeDefined();
    });

    expect(feedbackRes!.status).toBe(201);
    expect(qcOrdersRes!.status).toBe(200);
    expect(screen.getByText('공정능력지수')).toBeInTheDocument();
  });
});
