export function formatWon(amount: number): string {
  const rounded = Math.round(amount || 0);
  return `${new Intl.NumberFormat('ko-KR').format(rounded)}원`;
}

export function formatPercent(rate: number): string {
  const safe = Number(rate) || 0;
  return `${safe.toFixed(1)}%`;
}

export function formatYearMonth(ym: string): string {
  if (!ym || ym.length < 6) return ym || '';
  const y = ym.slice(0, 4);
  const m = ym.slice(4, 6);
  return `${y}.${m}`;
}

export function formatYearMonthKorean(ym: string): string {
  if (!ym || ym.length < 6) return ym || '';
  const y = ym.slice(0, 4);
  const m = parseInt(ym.slice(4, 6), 10);
  return `${y}년 ${m}월`;
}
