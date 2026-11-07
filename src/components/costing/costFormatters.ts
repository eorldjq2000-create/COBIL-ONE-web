const krwFormatter = new Intl.NumberFormat('ko-KR');

/**
 * 숫자를 한국어 통화 단위(원) 포맷으로 변환합니다.
 * bigint 및 number, string 입력을 모두 지원하여 정밀도 손실을 방지합니다.
 */
export function formatKrw(value: bigint | number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '0 원';
  }
  try {
    const bi = typeof value === 'bigint' ? value : typeof value === 'string' ? BigInt(value) : BigInt(Math.round(value));
    return `${krwFormatter.format(bi)} 원`;
  } catch {
    return '0 원';
  }
}

/**
 * 차이 금액을 부호(+/-)와 함께 포맷합니다.
 */
export function formatVarianceKrw(value: bigint | number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '0 원';
  }
  try {
    const bi = typeof value === 'bigint' ? value : typeof value === 'string' ? BigInt(value) : BigInt(Math.round(value));
    const sign = bi > BigInt(0) ? '+' : '';
    return `${sign}${krwFormatter.format(bi)} 원`;
  } catch {
    return '0 원';
  }
}

/**
 * 일반 숫자 포맷
 */
export function formatNumber(value: number | bigint | string | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '0';
  }
  try {
    const bi = typeof value === 'bigint' ? value : typeof value === 'string' ? BigInt(value) : value;
    return krwFormatter.format(bi);
  } catch {
    return '0';
  }
}
