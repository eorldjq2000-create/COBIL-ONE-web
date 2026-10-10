import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CarrierContractTable, type CarrierContractTableProps } from './CarrierContractTable';
import { type Contract } from './carrierContract.logic';

describe('CarrierContractTable (renderToStaticMarkup)', () => {
  const t = (k: string) => k;
  const noop = vi.fn();

  const makeContract = (overrides: Partial<Contract> = {}): Contract => ({
    carrier_code: 'CJ',
    issuer: 'goodsflow',
    biz_reg_no: '120****521',
    contract_code: 'AB****12',
    customer_no: 'CU****99',
    sender: { name: '테스트발송처', phone: '01012345678', zip: '04524', address: '서울 중구' },
    default_fare_type: 'CREDIT',
    approval: 'APPROVED',
    approval_message: '',
    approval_checked_at: null,
    active: true,
    has_secret: false,
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  });

  const render = (props: Partial<CarrierContractTableProps> = {}) => {
    return renderToStaticMarkup(
      React.createElement(CarrierContractTable, {
        contracts: [makeContract()],
        canManage: true,
        busyCode: null,
        t,
        onEdit: noop,
        onDeactivate: noop,
        onReactivate: noop,
        onCheck: noop,
        ...props,
      })
    );
  };

  it('canManage: false 일 때 모든 관리 버튼 미렌더', () => {
    const html = render({ canManage: false });
    expect(html).not.toContain('수정');
    expect(html).not.toContain('해지');
    expect(html).not.toContain('승인 상태 확인');
    expect(html).not.toContain('다시 켜기');
  });

  it('canManage: true 일 때 상태별 버튼 규칙 검증', () => {
    const approvedHtml = render({
      contracts: [makeContract({ approval: 'APPROVED', active: true })],
    });
    expect(approvedHtml).toContain('수정');
    expect(approvedHtml).toContain('해지');
    expect(approvedHtml).not.toContain('승인 상태 확인');

    const pendingHtml = render({
      contracts: [makeContract({ approval: 'PENDING', active: true })],
    });
    expect(pendingHtml).toContain('승인 상태 확인');
    expect(pendingHtml).toContain('수정');
    expect(pendingHtml).toContain('해지');

    const inactiveHtml = render({
      contracts: [makeContract({ active: false })],
    });
    expect(inactiveHtml).toContain('다시 켜기');
    expect(inactiveHtml).not.toContain('수정');
    expect(inactiveHtml).not.toContain('>해지<');
    expect(inactiveHtml).not.toContain('승인 상태 확인');
  });

  it('busyCode 가 해당 carrier_code 일 때 disabled 속성 검증', () => {
    const html = render({
      contracts: [makeContract({ carrier_code: 'CJ' })],
      busyCode: 'CJ',
    });
    expect(html).toContain('disabled=""');
  });

  it('가려진 계약코드 노출 및 secret / has_secret 미노출 검증', () => {
    const html = render({
      contracts: [makeContract({ contract_code: 'MASKED_CODE_XYZ', has_secret: true })],
    });
    expect(html).toContain('MASKED_CODE_XYZ');
    expect(html).not.toContain('has_secret');
    expect(html).not.toContain('secret');
  });

  it('반려 사유 HTML 특수문자 이스케이프 검증', () => {
    const html = render({
      contracts: [
        makeContract({
          approval: 'REJECTED',
          approval_message: '<b>x</b>',
        }),
      ],
    });
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('<b>x</b>');
  });
});
