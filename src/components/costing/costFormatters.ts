const krwFormatter = new Intl.NumberFormat('ko-KR');

/**
 * 숫자를 한국어 통화 단위(원) 포맷으로 변환합니다.
 * kst-guard 규칙 준수를 위해 toLocaleString 대신 Intl.NumberFormat을 사용합니다.
 */
export function formatKrw(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) {
    return '0 원';
  }
  return `${krwFormatter.format(Math.round(value))} 원`;
}

/**
 * 차이 금액을 부호(+/-)와 함께 포맷합니다.
 */
export function formatVarianceKrw(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) {
    return '0 원';
  }
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${krwFormatter.format(rounded)} 원`;
}

/**
 * 일반 숫자 포맷
 */
export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) {
    return '0';
  }
  return krwFormatter.format(value);
}
