export interface ProductSalesMargin {
  product_id: string
  product_name: string
  sales_amount: number
  cost_amount: number
  margin_amount: number
  margin_rate: number // 마진율 %
}

export interface AbcClassificationResult {
  product_id: string
  product_name: string
  sales_amount: number
  margin_rate: number
  cumulative_sales_ratio: number
  abc_class: 'A' | 'B' | 'C'
}

/**
 * 제품 매출액 파레토 누적 기반 ABC 등급 분류 엔진(Business Central Item ABC Analysis 와 같은 기준)
 * - 매출 내림차순으로 놓고, 그 품목 "직전까지의" 누적 매출 비율이 ABC_A_LIMIT 미만이면 A, ABC_B_LIMIT 미만이면 B, 나머지 C
 *   (누적이 경계에 처음 닿는 품목까지 그 등급 — 단일 품목은 A)
 * - 매출이 같은 품목은 같은 등급(정렬 위치로 등급이 갈리지 않게)
 * - 비교는 정수 곱셈(before*100 < limit*total)이라 반올림 오차가 없다
 */
export const ABC_A_LIMIT = 80
export const ABC_B_LIMIT = 95
export function calculateAbcClassification(products: ProductSalesMargin[]): AbcClassificationResult[] {
  if (!products || products.length === 0) return []

  const totalSales = products.reduce((acc, p) => acc + p.sales_amount, 0)
  if (totalSales === 0) return []

  // 매출액 내림차순 정렬
  const sorted = [...products].sort((a, b) => b.sales_amount - a.sales_amount)

  let cumulativeSales = 0
  let prevSales: number | null = null
  let prevClass: AbcClassificationResult['abc_class'] = 'A'

  return sorted.map((p) => {
    const before = cumulativeSales
    cumulativeSales += p.sales_amount
    const cumulativeRatio = Math.round((cumulativeSales / totalSales) * 100)

    let abcClass: AbcClassificationResult['abc_class'] = 'C'
    if (before * 100 < ABC_A_LIMIT * totalSales) {
      abcClass = 'A'
    } else if (before * 100 < ABC_B_LIMIT * totalSales) {
      abcClass = 'B'
    }
    if (prevSales !== null && p.sales_amount === prevSales) {
      abcClass = prevClass
    }
    prevSales = p.sales_amount
    prevClass = abcClass

    return {
      product_id: p.product_id,
      product_name: p.product_name,
      sales_amount: p.sales_amount,
      margin_rate: p.margin_rate,
      cumulative_sales_ratio: cumulativeRatio,
      abc_class: abcClass,
    }
  })
}
