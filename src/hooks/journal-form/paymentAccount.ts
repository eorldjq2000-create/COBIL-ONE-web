export type PaymentMethodType = 'CASH' | 'BANK' | 'CARD';

export interface AccountLike {
  code: string;
  name: string;
  [key: string]: any;
}

const DEFAULT_CODES: Record<PaymentMethodType, string> = {
  CASH: '101',
  BANK: '103',
  CARD: '253',
};

const TARGET_NAMES: Record<PaymentMethodType, string> = {
  CASH: '현금',
  BANK: '보통예금',
  CARD: '미지급금',
};

/**
 * 결제 수단('CASH' | 'BANK' | 'CARD')에 해당하는 계정과목 코드를 회사 Accounts 목록에서 이름으로 조회합니다.
 * 일치하는 계정과목이 없거나 목록이 비어있으면 표준 기본 코드(101, 103, 253)를 반환합니다.
 */
export function resolvePaymentAccount(
  method: PaymentMethodType,
  accounts?: AccountLike[] | null
): string {
  const targetName = TARGET_NAMES[method];
  if (Array.isArray(accounts) && accounts.length > 0 && targetName) {
    const matched = accounts.find((acc) => acc && acc.name && acc.name.trim() === targetName);
    if (matched && matched.code) {
      return matched.code;
    }
  }
  return DEFAULT_CODES[method] || '101';
}
