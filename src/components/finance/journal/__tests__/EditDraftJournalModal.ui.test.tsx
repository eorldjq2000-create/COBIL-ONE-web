import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import EditDraftJournalModal, { submitJournalUpdate, resolveModalIdempotencyKey } from '../EditDraftJournalModal';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock('@/lib/apiClient', () => ({ useApiClient: () => vi.fn() }));
vi.mock('@/components/common/ModalPortal', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));

describe('EditDraftJournalModal (sec12-12)', () => {
  it('불균형이면 저장 비활성 및 경고 문구 렌더링', () => {
    const unbalancedEntry = {
      id: 'entry-1', date: '2026-10-04', description: '불균형 전표',
      lines: [{ account_code: '101', debit: 10000, credit: 0 }, { account_code: '401', debit: 0, credit: 5000 }],
    };
    const html = renderToStaticMarkup(React.createElement(EditDraftJournalModal, { isOpen: true, entry: unbalancedEntry, onClose: () => {}, onSaved: () => {} }));
    expect(html).toContain('차변과 대변 합계가 같아야 합니다.');
    expect(html).toContain('disabled');
  });

  it('불균형이면 submitJournalUpdate에서 fetch 0회 호출 및 실패 반환', async () => {
    const mockApiFetch = vi.fn();
    const result = await submitJournalUpdate({
      id: 'entry-1', date: '2026-10-04', description: '불균형 전표',
      lines: [{ account_code: '101', debit: 10000, credit: 0 }, { account_code: '401', debit: 0, credit: 5000 }],
      apiFetch: mockApiFetch,
    });
    expect(result).toBe(false);
    expect(mockApiFetch).toHaveBeenCalledTimes(0);
  });

  it('균형이면 저장 시 version 및 전달된 idempotencyKey 전송', async () => {
    const mockApiFetch = vi.fn().mockResolvedValue({
      ok: true, status: 200, json: async () => ({ message: 'Journal updated successfully' }),
    });
    const onSaved = vi.fn(), onClose = vi.fn();
    const result = await submitJournalUpdate({
      id: 'entry-balanced-99', date: '2026-10-04', description: '사무용품 구입', memo: '비품비 처리',
      lines: [{ account_code: '801', debit: 50000, credit: 0 }, { account_code: '101', debit: 0, credit: 50000 }],
      version: 4, idempotencyKey: 'custom-idem-key-123',
      apiFetch: mockApiFetch, onSaved, onClose,
    });
    expect(result).toBe(true);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(mockApiFetch.mock.calls[0][1].body);
    expect(body.idempotencyKey).toBe('custom-idem-key-123');
    expect(body.payload.version).toBe(4);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('409 IDEMPOTENCY_KEY_REUSED 응답 시 직전 요청 안내 문구 호출', async () => {
    const mockApiFetch = vi.fn().mockResolvedValue({
      ok: false, status: 409,
      json: async () => ({ code: 'IDEMPOTENCY_KEY_REUSED', error: '이미 다른 요청으로 사용된 멱등키입니다.' }),
    });
    const onError = vi.fn();
    const result = await submitJournalUpdate({
      id: 'e-1', date: '2026-10-04', description: '테스트',
      lines: [{ account_code: '101', debit: 1000, credit: 0 }, { account_code: '401', debit: 0, credit: 1000 }],
      apiFetch: mockApiFetch, onError,
    });
    expect(result).toBe(false);
    expect(onError).toHaveBeenCalledWith('이미 다른 요청으로 사용된 멱등키입니다.');
  });

  describe('D4 키 수명 규칙 (resolveModalIdempotencyKey)', () => {
    it('재클릭 두 번이 같은 키 유지 (지문 불변)', () => {
      const fp = JSON.stringify({ id: 'e1', date: '2026-10-04', amount: 1000 });
      const first = resolveModalIdempotencyKey(null, null, fp);
      expect(first.key).toBeTruthy();
      const second = resolveModalIdempotencyKey(first.key, first.fingerprint, fp);
      expect(second.key).toBe(first.key);
      expect(second.fingerprint).toBe(fp);
    });

    it('내용 변경 시 새 키 발급', () => {
      const fp1 = JSON.stringify({ id: 'e1', date: '2026-10-04', amount: 1000 });
      const first = resolveModalIdempotencyKey(null, null, fp1);
      const fp2 = JSON.stringify({ id: 'e1', date: '2026-10-04', amount: 2000 });
      const second = resolveModalIdempotencyKey(first.key, first.fingerprint, fp2);
      expect(second.key).not.toBe(first.key);
      expect(second.fingerprint).toBe(fp2);
    });

    it('성공 후 키 폐기(null 초기화) 후 다음 제출 시 새 키 발급', () => {
      const fp = JSON.stringify({ id: 'e1', date: '2026-10-04', amount: 1000 });
      const first = resolveModalIdempotencyKey(null, null, fp);
      // 성공 시 null 초기화
      const afterSuccess = resolveModalIdempotencyKey(null, null, fp);
      expect(afterSuccess.key).not.toBe(first.key);
    });
  });
});
