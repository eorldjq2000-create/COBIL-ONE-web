export function formatWon(amount: number | null | undefined): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? Math.floor(amount) : 0;
  return `${new Intl.NumberFormat('ko-KR').format(safe)} 원`;
}

export function formatNumber(val: number | null | undefined): string {
  const safe = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
  return new Intl.NumberFormat('ko-KR').format(safe);
}

export function formatSignedWon(amount: number | null | undefined): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? Math.floor(amount) : 0;
  const sign = safe > 0 ? '+' : '';
  return `${sign}${new Intl.NumberFormat('ko-KR').format(safe)} 원`;
}
