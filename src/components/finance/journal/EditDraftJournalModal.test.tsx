import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import EditDraftJournalModal, { submitJournalUpdate } from './EditDraftJournalModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/lib/apiClient', () => ({
  useApiClient: () => vi.fn(),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

describe('EditDraftJournalModal', () => {
  it('불균형이면 저장 비활성 및 경고 문구 렌더링', () => {
    const unbalancedEntry = {
      id: 'entry-1',
      date: '2026-10-04',
      description: '불균형 전표',
      lines: [
        { account_code: '101', debit: 10000, credit: 0 },
        { account_code: '401', debit: 0, credit: 5000 },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(EditDraftJournalModal, {
        isOpen: true,
        entry: unbalancedEntry,
        onClose: () => {},
        onSaved: () => {},
      })
    );

    expect(html).toContain('차변과 대변 합계가 같아야 합니다.');
    expect(html).toContain('disabled');
  });

  it('불균형이면 submitJournalUpdate에서 fetch 0회 호출 및 실패 반환', async () => {
    const mockApiFetch = vi.fn();
    const result = await submitJournalUpdate({
      id: 'entry-1',
      date: '2026-10-04',
      description: '불균형 전표',
      lines: [
        { account_code: '101', debit: 10000, credit: 0 },
        { account_code: '401', debit: 0, credit: 5000 },
      ],
      apiFetch: mockApiFetch,
    });

    expect(result).toBe(false);
    expect(mockApiFetch).toHaveBeenCalledTimes(0);
  });

  it('균형이면 저장 시 fetch 인자 검증(경로, id, payload 키가 허용 목록 안, idempotencyKey 존재)', async () => {
    const mockApiFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: 'Journal updated successfully' }),
    });

    const onSaved = vi.fn();
    const onClose = vi.fn();

    const result = await submitJournalUpdate({
      id: 'entry-balanced-99',
      date: '2026-10-04',
      description: '사무용품 구입',
      memo: '비품비 처리',
      lines: [
        { account_code: '801', account_name: '소모품비', debit: 50000, credit: 0 },
        { account_code: '101', account_name: '현금', debit: 0, credit: 50000 },
      ],
      apiFetch: mockApiFetch,
      onSaved,
      onClose,
    });

    expect(result).toBe(true);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);

    const [calledPath, calledInit] = mockApiFetch.mock.calls[0];
    expect(calledPath).toBe('/api/finance/journal/update');
    expect(calledInit.method).toBe('POST');

    const body = JSON.parse(calledInit.body);
    expect(body.id).toBe('entry-balanced-99');
    expect(typeof body.idempotencyKey).toBe('string');
    expect(body.idempotencyKey.length).toBeGreaterThan(10);

    const allowedPayloadKeys = new Set([
      'date', 'description', 'lines', 'client', 'client_id', 'client_name',
      'project', 'project_id', 'project_name', 'type', 'total_amount',
      'paymentMethod', 'method', 'category', 'memo', 'notes', 'receipt_url', 'version'
    ]);
    const payloadKeys = Object.keys(body.payload);
    for (const key of payloadKeys) {
      expect(allowedPayloadKeys.has(key)).toBe(true);
    }

    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('403 응답이면 onSaved 미호출', async () => {
    const mockApiFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: '재무/회계 수정 권한이 없습니다.' }),
    });

    const onSaved = vi.fn();
    const onError = vi.fn();

    const result = await submitJournalUpdate({
      id: 'entry-forbidden-1',
      date: '2026-10-04',
      description: '권한 없는 전표 수정',
      lines: [
        { account_code: '801', debit: 30000, credit: 0 },
        { account_code: '101', debit: 0, credit: 30000 },
      ],
      apiFetch: mockApiFetch,
      onSaved,
      onError,
    });

    expect(result).toBe(false);
    expect(onSaved).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith('재무/회계 수정 권한이 없습니다.');
  });
});
