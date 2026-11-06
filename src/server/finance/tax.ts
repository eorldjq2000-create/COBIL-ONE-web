import { PoolClient } from 'pg';

export type RoundingMode = 'FLOOR' | 'ROUND' | 'CEIL';

/**
 * 부가세 10% 계산 함수
 * 회사 설정(app.company_setting의 'vat_rounding' 또는 'tax')에서 반올림 규칙을 조회하며,
 * 설정이 없으면 한국 부가가치세법 기본 원칙(원 미만 절사) 및 ADR 규약에 따라 원 단위 내림(FLOOR)을 적용합니다.
 */
export async function calculateTaxAmount(
  client: PoolClient,
  companyId: string,
  supplyAmount: number
): Promise<number> {
  const settingRes = await client.query(
    `SELECT value FROM app.company_setting
     WHERE company_id = $1
       AND (setting_key = 'vat_rounding' OR setting_key = 'tax')
       AND effective_from <= clock_timestamp()
       AND (effective_to IS NULL OR effective_to > clock_timestamp())
       AND cancelled_at IS NULL
     ORDER BY effective_from DESC LIMIT 1`,
    [companyId]
  );

  let mode: RoundingMode = 'FLOOR';
  if (settingRes.rows.length > 0) {
    const val = settingRes.rows[0].value;
    if (typeof val === 'string') {
      mode = val.toUpperCase() as RoundingMode;
    } else if (val && typeof val === 'object' && val.rounding) {
      mode = String(val.rounding).toUpperCase() as RoundingMode;
    }
  }

  const rawTax = supplyAmount * 0.1;
  switch (mode) {
    case 'ROUND':
      return Math.round(rawTax);
    case 'CEIL':
      return Math.ceil(rawTax);
    case 'FLOOR':
    default:
      // ADR 및 부가가치세법 원 단위 절사(내림) 기본값
      return Math.floor(rawTax);
  }
}
