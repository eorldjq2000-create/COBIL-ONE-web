import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import QcContent from '../components/QcContent';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/useVisionFeedback', () => ({ useVisionFeedback: () => ({ submitting: false, handleSendFeedback: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

describe('QC criteria unavailable', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });
  afterEach(() => { cleanup(); restoreAuth(); vi.unstubAllGlobals(); });

  it.each(['empty', 'error', 'other-item'])('검사 기준서 %s이면 준비 중으로 제출을 막는다', async scenario => {
    fetchMock.mockImplementation(async input => {
      const url = String(input);
      if (url.includes('/production-orders')) return jsonResponse({ rows: [{
        id: '11111111-1111-4111-8111-111111111111', document_no: 'PRD-NO-SPEC',
        item_id: 'item-1', bom_id: 'bom-1', planned_quantity: '10', status: 'COMPLETED',
      }] });
      if (url.includes('/quality-specs')) {
        if (scenario === 'error') return jsonResponse({ error: { code: 'FORBIDDEN' } }, 403);
        return jsonResponse({ rows: scenario === 'other-item' ? [{
          id: '22222222-2222-4222-8222-222222222222', item_id: 'item-2', revision: '다른 품목 기준서',
          valid_from: '2026-01-01', valid_to: null, status: 'DRAFT',
        }] : [] });
      }
      return jsonResponse({ rows: [] });
    });
    render(<QcContent isEmbedded />);
    fireEvent.click(await screen.findByRole('button', { name: 'QC 검사 실행' }));
    const submit = await screen.findByRole('button', { name: '준비 중' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.submit(submit.closest('form')!);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    expect(screen.queryByRole('option', { name: '다른 품목 기준서' })).toBeNull();
    if (scenario === 'error') expect(screen.getByRole('alert').textContent).toContain('불러오지 못했습니다');
  });
});
