import { RoundingMode } from './tax';

export const DEFAULT_FX_ROUNDING: RoundingMode = 'ROUND';

const AMOUNT_REGEX = /^-?\d{1,16}(\.\d{1,4})?$/;
const RATE_REGEX = /^\d{1,10}(\.\d{1,10})?$/;

const MIN_BIGINT_64 = BigInt('-9223372036854775808');
const MAX_BIGINT_64 = BigInt('9223372036854775807');
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);
const SCALE_14 = BigInt('100000000000000');

/**
 * 외화 금액과 환율을 곱하여 원화(KRW) 정수(원 단위)로 변환합니다.
 * 계산은 BigInt 고정소수점으로 정밀 수행하여 부동소수점 오차를 방지합니다.
 */
export function convertToKrw(
  amount: string,
  rate: string,
  mode: RoundingMode
): bigint {
  if (!AMOUNT_REGEX.test(amount) || !RATE_REGEX.test(rate)) {
    throw new Error('INVALID_FORMAT: amount 또는 rate 형식 검증 실패');
  }

  const isNegative = amount.startsWith('-');
  const absAmount = isNegative ? amount.slice(1) : amount;

  const [aInt, aFrac = ''] = absAmount.split('.');
  const aPadded = aFrac.padEnd(4, '0');
  const aBig = BigInt(aInt + aPadded); // 10^4 scale

  const [rInt, rFrac = ''] = rate.split('.');
  const rPadded = rFrac.padEnd(10, '0');
  const rBig = BigInt(rInt + rPadded); // 10^10 scale

  const product = aBig * rBig; // 10^14 scale
  const scale = SCALE_14;
  const quotient = product / scale;
  const remainder = product % scale;

  let absResult: bigint;
  const half = scale / TWO;

  switch (mode) {
    case 'ROUND':
      absResult = remainder >= half ? quotient + ONE : quotient;
      break;
    case 'CEIL':
      absResult = remainder > ZERO ? quotient + ONE : quotient;
      break;
    case 'FLOOR':
      absResult = quotient;
      break;
    default:
      throw new Error(`INVALID_ROUNDING_MODE: 지원하지 않는 반올림 모드 (${mode})`);
  }

  const finalResult = isNegative && absResult !== ZERO ? -absResult : absResult;

  if (finalResult < MIN_BIGINT_64 || finalResult > MAX_BIGINT_64) {
    throw new Error('OVERFLOW: 환산 결과가 bigint 범위를 초과했습니다');
  }

  return finalResult;
}

/**
 * 회사의 환율 반올림 설정(fx_rounding)을 조회합니다.
 * 설정이 존재하지 않으면 기본값인 DEFAULT_FX_ROUNDING ('ROUND')를 반환합니다.
 * 설정값이 FLOOR/ROUND/CEIL 이외인 경우 조용히 넘어가지 않고 에러를 발생시킵니다.
 */
export async function readFxRounding(
  client: { query: (text: string, params: any[]) => Promise<any> },
  companyId: string
): Promise<RoundingMode> {
  const settingRes = await client.query(
    `SELECT value FROM app.company_setting
     WHERE company_id = $1
       AND setting_key = 'fx_rounding'
       AND effective_from <= clock_timestamp()
       AND (effective_to IS NULL OR effective_to > clock_timestamp())
       AND cancelled_at IS NULL
     ORDER BY effective_from DESC LIMIT 1`,
    [companyId]
  );

  if (settingRes.rows.length === 0) {
    return DEFAULT_FX_ROUNDING;
  }

  const rawVal = settingRes.rows[0].value;
  let modeStr = '';
  if (typeof rawVal === 'string') {
    modeStr = rawVal.trim().toUpperCase();
  } else if (rawVal && typeof rawVal === 'object') {
    modeStr = String(rawVal.rounding || rawVal.mode || rawVal.value || '').trim().toUpperCase();
  }

  if (modeStr === 'FLOOR' || modeStr === 'ROUND' || modeStr === 'CEIL') {
    return modeStr;
  }

  throw new Error(`INVALID_FX_ROUNDING: 유효하지 않은 반올림 설정 (${modeStr || JSON.stringify(rawVal)})`);
}
