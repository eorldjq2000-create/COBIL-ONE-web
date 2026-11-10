// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from './fixtures';
import BomPageClient, { BomItem } from '@/app/[lang]/production/bom/components/BomPageClient';
import MpsContent from '@/app/[lang]/production/mps/components/MpsContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', company_code: 'COMP_A', role: 'admin' },
    currentViewBranchId: null,
  }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('PGR38-ID1 Idempotency Key UI Tests', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth('test-token').provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  describe('BomPageClient handleBackfill idempotency', () => {
    const dummyBom: BomItem = {
      id: 'bom-001',
      product_name: '테스트 브래킷',
      product_code: 'BRK-001',
      unit: 'EA',
      current_rev: 'A',
      materials: [{ name: '강판', qty: 1, unit: 'EA', sku_code: 'MAT-STEEL' }],
    };

    it('(a) first call fails (ok:false) and retry sends the SAME Idempotency-Key; (c) key is non-empty', async () => {
      const keys: string[] = [];
      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        if (url.includes('/api/v2/production/eco')) {
          const key = headers.get('Idempotency-Key') || '';
          keys.push(key);
          return new Response(JSON.stringify({ error: 'SERVER_ERROR' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return jsonResponse({ rows: [] });
      });

      render(<BomPageClient initialBoms={[dummyBom]} />);
      const btn = screen.getByText('BOM 개정 백필');

      // 1st click -> failure
      fireEvent.click(btn);
      await waitFor(() => expect(keys.length).toBe(1));
      const firstKey = keys[0];
      expect(firstKey).toBeTruthy(); // (c) non-empty

      // 2nd click (retry after failure) -> should send SAME Idempotency-Key
      fireEvent.click(btn);
      await waitFor(() => expect(keys.length).toBe(2));
      const secondKey = keys[1];
      expect(secondKey).toBe(firstKey); // (a) same key on retry
    });

    it('(b) successful call clears idempotencyRef so next distinct operation uses a DIFFERENT key', async () => {
      const keys: string[] = [];
      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        if (url.includes('/api/v2/production/eco')) {
          const key = headers.get('Idempotency-Key') || '';
          keys.push(key);
          return jsonResponse({ success: true, backfilled: 0 });
        }
        return jsonResponse({ rows: [] });
      });

      render(<BomPageClient initialBoms={[dummyBom]} />);
      const btn = screen.getByText('BOM 개정 백필');

      // 1st click -> success
      fireEvent.click(btn);
      await waitFor(() => expect(keys.length).toBe(1));
      const firstKey = keys[0];
      expect(firstKey).toBeTruthy();

      // 2nd click -> should use DIFFERENT key after success
      fireEvent.click(btn);
      await waitFor(() => expect(keys.length).toBe(2));
      const secondKey = keys[1];
      expect(secondKey).toBeTruthy();
      expect(secondKey).not.toBe(firstKey); // (b) different key on subsequent action
    });
  });

  describe('MpsContent handleConfirmMps idempotency', () => {
    it('(a) first call fails and retry sends the SAME Idempotency-Key, and (c) key is non-empty', async () => {
      const keys: string[] = [];
      let shouldFail = true;

      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input);
        const method = (init?.method || 'GET').toUpperCase();
        const headers = new Headers(init?.headers);

        if (url.includes('/api/v2/r/sales-orders') && method === 'GET') {
          return jsonResponse({
            rows: [{ id: 'so-1', item_code: 'ITEM-A', qty: 100, due_date: '2026-11-20', status: 'CONFIRMED' }],
          });
        }
        if (url.includes('/api/v2/r/equipment') && method === 'GET') {
          return jsonResponse({
            rows: [{ id: 'eq-1', name: 'Line 1', hourly_output_qty: 20, max_hours_per_day: 8 }],
          });
        }
        if (url.includes('/api/v2/production/forecast-mps') && method === 'POST') {
          const key = headers.get('Idempotency-Key') || '';
          keys.push(key);
          if (shouldFail) {
            return new Response(JSON.stringify({ error: 'TEMP_FAIL' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return jsonResponse({ success: true, message: 'MPS 확정 완료' });
        }
        return jsonResponse({ rows: [] });
      });

      render(<MpsContent />);
      await waitFor(() => expect(screen.getByText('ITEM-A')).toBeDefined());

      const confirmBtn = screen.getByText('MPS 주생산계획 확정');

      // 1st click -> failure
      fireEvent.click(confirmBtn);
      await waitFor(() => expect(keys.length).toBe(1));
      const firstKey = keys[0];
      expect(firstKey).toBeTruthy(); // (c) non-empty

      // 2nd click -> retry
      fireEvent.click(confirmBtn);
      await waitFor(() => expect(keys.length).toBe(2));
      const secondKey = keys[1];
      expect(secondKey).toBe(firstKey); // (a) same key on retry
    });
  });
});
