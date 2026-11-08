import { safeFetch } from '../outbound';

export interface KoreaEximConfig {
  baseUrl: string;
  authKey: string;
}

export interface ExchangeRateResult {
  currency: string;
  krwPerUnit: string;
}

interface RawKoreaEximItem {
  result?: number;
  cur_unit?: string;
  deal_bas_r?: string;
}

const TEN = BigInt(10);
const TWO = BigInt(2);

/**
 * BigInt 기반 고정밀 문자열 십진 나눗셈 함수 (Number 부동소수점 금지)
 */
export function divideDecimalString(amountStr: string, divisor: number, maxDecimals = 10): string {
  const clean = amountStr.replace(/,/g, '').trim();
  const isNegative = clean.startsWith('-');
  const abs = isNegative ? clean.slice(1) : clean;
  const [intPart = '0', fracPart = ''] = abs.split('.');

  const extraScale = maxDecimals + 4;
  const unscaled = BigInt(intPart + fracPart) * (TEN ** BigInt(extraScale));
  const divBig = BigInt(divisor);

  const quotient = unscaled / divBig;
  const scaleDiff = BigInt(extraScale - maxDecimals);
  const roundingFactor = TEN ** scaleDiff;
  const rounded = (quotient + roundingFactor / TWO) / roundingFactor;

  const factor = TEN ** BigInt(maxDecimals);
  const intResult = rounded / factor;
  const fracResult = (rounded % factor).toString().padStart(maxDecimals, '0');

  const trimmedFrac = fracResult.replace(/0+$/, '');
  let result = trimmedFrac ? `${intResult}.${trimmedFrac}` : `${intResult}`;
  if (isNegative && result !== '0') {
    result = `-${result}`;
  }
  return result;
}

/**
 * 한국수출입은행 현재 환율 API를 조회하여 1단위당 원화 환율을 파싱합니다.
 */
export async function fetchKoreaEximRates(
  cfg: KoreaEximConfig,
  date: string
): Promise<ExchangeRateResult[]> {
  const formattedDate = date.replace(/-/g, '');
  const url = `${cfg.baseUrl.replace(/\/+$/, '')}/site/program/financial/exchangeJSON?authkey=${encodeURIComponent(
    cfg.authKey
  )}&searchdate=${formattedDate}&data=AP01`;

  const res = await safeFetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    throw new Error('FX_SOURCE_ERROR: 환율 제공처 HTTP 응답 오류');
  }

  const data = (await res.json()) as RawKoreaEximItem[] | null;
  if (data === null) {
    return [];
  }
  if (!Array.isArray(data)) {
    throw new Error('FX_SOURCE_ERROR: 응답 형식이 올바르지 않습니다');
  }

  if (data.length === 0) {
    return [];
  }

  const results: ExchangeRateResult[] = [];

  for (const item of data) {
    if (item.result !== 1) {
      throw new Error('FX_SOURCE_ERROR: 키 오류 또는 호출 한도 초과');
    }

    const curUnit = String(item.cur_unit || '').trim();
    const match = curUnit.match(/^([A-Za-z]{3})(?:\((\d+)\))?$/);
    if (!match) continue;

    const currency = match[1].toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency) || currency === 'KRW') {
      continue;
    }

    const unit = match[2] ? parseInt(match[2], 10) : 1;
    const dealBasR = String(item.deal_bas_r || '').replace(/,/g, '').trim();
    if (!dealBasR || !/^\d+(\.\d+)?$/.test(dealBasR)) {
      continue;
    }

    const krwPerUnit = divideDecimalString(dealBasR, unit, 10);
    results.push({
      currency,
      krwPerUnit,
    });
  }

  return results;
}
