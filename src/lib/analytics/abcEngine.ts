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
 * 제품 매출액 & 마진 기여도 파레토(80/20) 누적 연산 기반 ABC 등급 분류 엔진
 * - A등급: 상위 80% 핵심 매출 품목
 * - B등급: 상위 80%~95% 일반 품목
 * - C등급: 하위 5% 저효율 품목
 */
export function calculateAbcClassification(products: ProductSalesMargin[]): AbcClassificationResult[] {
  if (!products || products.length === 0) return []

  const totalSales = products.reduce((acc, p) => acc + p.sales_amount, 0)
  if (totalSales === 0) return []

  // 매출액 내림차순 정렬
  const sorted = [...products].sort((a, b) => b.sales_amount - a.sales_amount)

  let cumulativeSales = 0

  return sorted.map((p) => {
    cumulativeSales += p.sales_amount
    const cumulativeRatio = Math.round((cumulativeSales / totalSales) * 100)

    let abcClass: AbcClassificationResult['abc_class'] = 'A'
    if (cumulativeRatio > 95) {
      abcClass = 'C'
    } else if (cumulativeRatio > 80) {
      abcClass = 'B'
    }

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
