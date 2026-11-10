import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AutoPayConsentSection } from '../AutoPayConsentSection';
import { CheckoutConsentBox, CheckoutConsent } from '../CheckoutConsentBox';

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

describe('AutoPayConsentSection & CheckoutConsentBox AutoPay Integration', () => {
  const dummyT = (key: string) => key;
  const originalEnv = process.env.NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY = 'test_channel_key';
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY = originalEnv;
  });

  it('기본 once: 4항목 및 별도 체크박스가 렌더링되지 않는다', () => {
    const tree = AutoPayConsentSection({
      value: 'once',
      onChange: vi.fn(),
      autoAgreed: false,
      onAutoAgreedChange: vi.fn(),
      monthlyAmount: 50000,
      t: dummyT,
    });

    const inputs = findInputs(tree);
    const onceRadio = inputs.find((i) => i.props?.value === 'once');
    expect(onceRadio?.props?.checked).toBe(true);

    expect(findTextInTree(tree, '등록한 카드로 매월 자동 결제됩니다.')).toBe(false);
    expect(findTextInTree(tree, '위 내용을 확인했고 매월 자동결제에 동의합니다')).toBe(false);
  });

  it('auto 선택 시 4항목 렌더 + 체크박스 기본 해제', () => {
    const tree = AutoPayConsentSection({
      value: 'auto',
      onChange: vi.fn(),
      autoAgreed: false,
      onAutoAgreedChange: vi.fn(),
      monthlyAmount: 50000,
      t: dummyT,
    });

    expect(findTextInTree(tree, '결제 주기: 1개월')).toBe(true);
    expect(findTextInTree(tree, '50,000')).toBe(true);
    expect(findTextInTree(tree, '등록한 카드로 매월 자동 결제됩니다.')).toBe(true);
    expect(findTextInTree(tree, '해지: 설정 > 구독에서 언제든 해지')).toBe(true);
    expect(findTextInTree(tree, '위 내용을 확인했고 매월 자동결제에 동의합니다')).toBe(true);

    const inputs = findInputs(tree);
    const autoAgreeCheckbox = inputs.find((i) => i.props?.type === 'checkbox');
    expect(autoAgreeCheckbox?.props?.checked).toBe(false);
  });

  it('채널 키 없으면 CheckoutConsentBox 에 섹션 없음', () => {
    delete process.env.NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY;

    const consent: CheckoutConsent = { agreed: false, buyer: { is_business: false } };
    const tree = CheckoutConsentBox({
      consent,
      onChange: vi.fn(),
      userRole: 'personal',
      t: dummyT,
      isAutoPayReady: true,
    });

    expect(findTextInTree(tree, '매월 자동결제')).toBe(false);
    expect(findTextInTree(tree, '이번 달만 결제')).toBe(false);
  });

  it('auto + 미체크 -> agreed false (결제 버튼 비활성 상태 유지)', () => {
    const onChange = vi.fn();
    const consent: CheckoutConsent = {
      agreed: true,
      refundAgreed: true,
      buyer: { is_business: false },
      payMethod: 'auto',
      autoAgreed: false,
    };

    const tree = CheckoutConsentBox({
      consent,
      onChange,
      userRole: 'personal',
      t: dummyT,
      isAutoPayReady: true,
    });

    const inputs = findInputs(tree);
    const refundCheckbox = inputs.find((i) => i.props?.className?.includes('mt-1'));
    // 환불 동의 체크박스 토글 시도
    refundCheckbox?.props?.onChange?.({ target: { checked: true } });

    expect(onChange).toHaveBeenCalled();
    const lastCallArg = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(lastCallArg.agreed).toBe(false);
  });
});
