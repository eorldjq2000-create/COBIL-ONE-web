// ponytail: 잔액 음수만 본다. 14일 수금·지출 예측(cashFlowForecastEngine)이 연결되면 그때 정교화
export function shouldShowTreasuryAlert({
  currentBalance,
  loading = false,
}: {
  currentBalance: number;
  loading?: boolean;
}): boolean {
  if (loading) {
    return false;
  }
  return currentBalance < 0;
}
