export function formatPriceIncreaseNoticeMessage(params: {
  nextChargeOn: string;
  fromAmount: number;
  toAmount: number;
  cardLabel?: string;
}): string {
  const card = params.cardLabel ? `등록 카드 ${params.cardLabel}` : '등록된 카드';
  const fromStr = `${params.fromAmount.toLocaleString('ko-KR')}원`;
  const toStr = `${params.toAmount.toLocaleString('ko-KR')}원`;
  return `${params.nextChargeOn} 결제일부터 월 구독료가 ${fromStr}에서 ${toStr}으로 변경될 예정입니다. (결제수단: ${card})\n동의하지 않으면 해당 결제일에 자동결제가 종료되며 이미 결제한 기간은 만료일까지 이용할 수 있습니다.\n설정 > 구독에서 동의·거절 또는 자동결제 해지를 할 수 있습니다.`;
}

export function formatPreNoticeMessage(params: {
  nextChargeOn: string;
  plannedAmount: number;
  cardLabel?: string;
}): string {
  const card = params.cardLabel ? `등록 카드 ${params.cardLabel}` : '등록된 카드';
  const amountStr = `${params.plannedAmount.toLocaleString('ko-KR')}원`;
  return `${params.nextChargeOn}에 정기결제가 진행될 예정입니다. 결제 예정 금액은 ${amountStr}(크레딧 차감 전 월 금액)이며 결제수단은 ${card}입니다.\n설정 > 구독에서 해지할 수 있습니다.`;
}
