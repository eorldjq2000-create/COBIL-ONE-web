import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import {
  CheckoutConsentBox,
  CONSUMER_REFUND_NOTICE,
  BUSINESS_REFUND_NOTICE,
  CheckoutConsent,
} from '../CheckoutConsentBox';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

function findTextInTree(node: any, target: string): boolean {
  if (!node) return false;
  if (typeof node === 'string') return node.includes(target);
  if (Array.isArray(node)) return node.some((child) => findTextInTree(child, target));
  if (typeof node === 'object' && node.props) {
    return findTextInTree(node.props.children, target);
  }
  return false;
}

function findInputs(node: any): any[] {
  const result: any[] = [];
  function walk(curr: any) {
    if (!curr) return;
    if (Array.isArray(curr)) {
      curr.forEach(walk);
      return;
    }
    if (typeof curr === 'object') {
      if (curr.type === 'input') result.push(curr);
      if (curr.props?.children) walk(curr.props.children);
    }
  }
  walk(node);
  return result;
}

describe('CheckoutConsentBox', () => {
  const dummyT = (key: string) => key;

  it('소비자/사업자 환불 문구가 설계 원문과 정확히 일치한다', () => {
    expect(CONSUMER_REFUND_NOTICE).toBe(
      '개인 이용자는 결제일(갱신은 새 이용 기간 시작일)부터 7일 이내에 청약을 철회할 수 있고 3영업일 이내에 환불됩니다. 7일이 지나면 당월 요금은 환불하지 않으며, 해지하면 다음 결제부터 청구되지 않습니다.'
    );
    expect(BUSINESS_REFUND_NOTICE).toBe(
      '결제일부터 7일 이내이고 그 기간에 데이터 생성·수정·삭제, 내려받기, AI 호출 기록이 없으면 전액 환불합니다. 그 밖에는 당월 요금을 환불하지 않으며, 해지하면 다음 결제부터 청구되지 않습니다.'
    );
  });

  it('personal 역할 사용자는 사업자 선택 체크박스가 렌더링되지 않는다', () => {
    const consent: CheckoutConsent = { agreed: false, buyer: { is_business: false } };
    const onChange = vi.fn();

    const tree = CheckoutConsentBox({
      consent,
      onChange,
      userRole: 'personal',
      t: dummyT,
    });

    expect(findTextInTree(tree, '사업자이며 사업 목적으로 구매합니다')).toBe(false);
    expect(findTextInTree(tree, CONSUMER_REFUND_NOTICE)).toBe(true);
  });

  it('master 역할 사용자는 사업자 선택 체크박스가 렌더링된다', () => {
    const consent: CheckoutConsent = { agreed: false, buyer: { is_business: false } };
    const onChange = vi.fn();

    const tree = CheckoutConsentBox({
      consent,
      onChange,
      userRole: 'master',
      t: dummyT,
    });

    expect(findTextInTree(tree, '사업자이며 사업 목적으로 구매합니다')).toBe(true);
    expect(findTextInTree(tree, CONSUMER_REFUND_NOTICE)).toBe(true);
  });

  it('사업자 선택 시 사업자등록번호가 유효하지 않으면 동의 완료가 불가하다', () => {
    const consent: CheckoutConsent = {
      agreed: false,
      buyer: { is_business: true, brn: '1234567890' },
    };
    const onChange = vi.fn();

    const tree = CheckoutConsentBox({
      consent,
      onChange,
      userRole: 'master',
      t: dummyT,
    });

    expect(findTextInTree(tree, BUSINESS_REFUND_NOTICE)).toBe(true);
    expect(findTextInTree(tree, '유효한 사업자등록번호 10자리를 입력해 주세요.')).toBe(true);

    const inputs = findInputs(tree);
    const agreeCheckbox = inputs.find((inp) => inp.props?.className?.includes('mt-1'));
    expect(agreeCheckbox?.props?.disabled).toBe(true);

    agreeCheckbox?.props?.onChange?.({ target: { checked: true } });
    expect(onChange).toHaveBeenCalledWith({
      agreed: false,
      buyer: { is_business: true, brn: '1234567890' },
      refundAgreed: false,
    });
  });

  it('유효한 사업자번호(1208147521) 입력 시 동의 완료가 가능하다', () => {
    const consent: CheckoutConsent = {
      agreed: false,
      buyer: { is_business: true, brn: '1208147521' },
    };
    const onChange = vi.fn();

    const tree = CheckoutConsentBox({
      consent,
      onChange,
      userRole: 'master',
      t: dummyT,
    });

    expect(findTextInTree(tree, '유효한 사업자등록번호 10자리를 입력해 주세요.')).toBe(false);

    const inputs = findInputs(tree);
    const agreeCheckbox = inputs.find((inp) => inp.props?.className?.includes('mt-1'));
    expect(agreeCheckbox?.props?.disabled).toBe(false);

    agreeCheckbox?.props?.onChange?.({ target: { checked: true } });
    expect(onChange).toHaveBeenCalledWith({
      agreed: true,
      buyer: { is_business: true, brn: '1208147521' },
      refundAgreed: true,
    });
  });
});
