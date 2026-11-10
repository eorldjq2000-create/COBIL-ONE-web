import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditCounterpartyModal, submitCounterpartyUpdate } from '../EditCounterpartyModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

describe('EditCounterpartyModal', () => {
  it('모달 오픈 시 거래처 정보가 폼에 정상 렌더링됨', () => {
    const mockCounterparty = {
      id: 'cp-001',
      client_name: '테스트상사',
      contact: '010-1234-5678',
      email: 'test@biz.com',
      business_number: '123-45-67890',
      biz_no: '123-45-67890',
      credit_limit: 0,
      warehouse_ids: ['ALL'],
      company_code: 'COMP_01',
      created_at: '2026-10-01',
    };

    const html = renderToStaticMarkup(
      React.createElement(EditCounterpartyModal, {
        isOpen: true,
        counterparty: mockCounterparty,
        onClose: () => {},
      })
    );

    expect(html).toContain('거래처 수정');
    expect(html).toContain('테스트상사');
    expect(html).toContain('123-45-67890');
    expect(html).toContain('010-1234-5678');
  });

  it('저장 시 PUT 경로 및 body 인자 검증', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });

    const onSuccess = vi.fn();
    const onClose = vi.fn();

    const result = await submitCounterpartyUpdate({
      id: 'client-777',
      input: {
        client_name: '신규상호명',
        business_number: '987-65-43210',
        contact: '02-123-4567',
        email: 'sales@newname.com',
      },
      fetchFn: mockFetch as unknown as typeof fetch,
      onSuccess,
      onClose,
    });

    expect(result).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toBe('/api/finance/counterparties/client-777');
    expect(calledInit.method).toBe('PUT');
    expect(calledInit.headers).toEqual({ 'Content-Type': 'application/json' });

    const body = JSON.parse(calledInit.body);
    expect(body.client_name).toBe('신규상호명');
    expect(body.business_number).toBe('987-65-43210');
    expect(body.contact).toBe('02-123-4567');
    expect(body.email).toBe('sales@newname.com');

    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('실패 시 목록 갱신 미호출', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: '이미 존재하는 거래처명입니다.' }),
    });

    const onSuccess = vi.fn();
    const onError = vi.fn();

    const result = await submitCounterpartyUpdate({
      id: 'client-dup-1',
      input: {
        client_name: '중복거래처',
        business_number: '111-22-33333',
      },
      fetchFn: mockFetch as unknown as typeof fetch,
      onSuccess,
      onError,
    });

    expect(result).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith('이미 존재하는 거래처명입니다.');
  });
});
