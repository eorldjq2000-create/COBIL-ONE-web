export interface ReceivablePayableInvoice {
  invoice_id: string
  client_name: string
  currency: 'KRW' | 'USD' | 'EUR' | 'JPY'
  amount_foreign: number
  due_date: string // "2026-06-01"
  type: 'AR' | 'AP' // AR: 매출채권, AP: 매입채무
}

export interface AgingBucketSummary {
  bucket_0_30: number
  bucket_31_60: number
  bucket_61_90: number
  bucket_90_plus: number
  total_krw: number
  bad_debt_allowance_krw: number // K-IFRS 대손충당금
}

// 마감 고시 환율 테이블 (Closing Rates)
const CLOSING_EXCHANGE_RATES: Record<string, number> = {
  KRW: 1.0,
  USD: 1380.5,
  EUR: 1495.2,
  JPY: 9.15, // 1엔당 원화 환산
}

/**
 * 다통화(Multi-Currency) 외화 채권 마감 환율 평가 연산
 */
export function convertToKrw(amount: number, currency: string): number {
  const rate = CLOSING_EXCHANGE_RATES[currency] || 1.0
  return amount * rate
}

/**
 * K-IFRS / US-GAAP 회계기준 구간별 대손충당금(Bad Debt Allowance) 자동 추산 연산
 * - 0~30일: 1%
 * - 31~60일: 5%
 * - 61~90일: 15%
 * - 90일 초과: 50%
 */
export function calculateAgingSummary(invoices: ReceivablePayableInvoice[]): AgingBucketSummary {
  const summary: AgingBucketSummary = {
    bucket_0_30: 0,
    bucket_31_60: 0,
    bucket_61_90: 0,
    bucket_90_plus: 0,
    total_krw: 0,
    bad_debt_allowance_krw: 0,
  }

  const now = Date.now()

  invoices.forEach((inv) => {
    const krwValue = convertToKrw(inv.amount_foreign, inv.currency)
    const dueTime = new Date(inv.due_date).getTime()
    const overdueDays = Math.max(0, Math.floor((now - dueTime) / (1000 * 60 * 60 * 24)))

    summary.total_krw += krwValue

    if (overdueDays <= 30) {
      summary.bucket_0_30 += krwValue
      summary.bad_debt_allowance_krw += krwValue * 0.01 // 1% 충당금
    } else if (overdueDays <= 60) {
      summary.bucket_31_60 += krwValue
      summary.bad_debt_allowance_krw += krwValue * 0.05 // 5% 충당금
    } else if (overdueDays <= 90) {
      summary.bucket_61_90 += krwValue
      summary.bad_debt_allowance_krw += krwValue * 0.15 // 15% 충당금
    } else {
      summary.bucket_90_plus += krwValue
      summary.bad_debt_allowance_krw += krwValue * 0.50 // 50% 충당금
    }
  })

  return summary
}
