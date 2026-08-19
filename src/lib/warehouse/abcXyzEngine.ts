export interface ItemDemandData {
  itemCode: string;
  itemName: string;
  unitPrice: number;
  monthlyDemands: number[]; // 최근 6~12개월 수요량
  leadTimeDays: number;     // 리드타임(일)
}

export interface AbcXyzAnalysisResult {
  itemCode: string;
  itemName: string;
  totalAnnualValue: number;  // 연간 사용 금액
  abcClass: 'A' | 'B' | 'C'; // A: 상위 80% 가치, B: 15%, C: 5%
  cv: number;                // 변동 계수 (Coefficient of Variation)
  xyzClass: 'X' | 'Y' | 'Z'; // X: 안정적(CV <= 0.5), Y: 변동성 보통(0.5 < CV <= 1.0), Z: 불규칙(CV > 1.0)
  matrixCode: string;        // 'AX', 'AY', 'AZ', 'BX', 'BY', 'BZ', 'CX', 'CY', 'CZ'
  averageDailyDemand: number;
  safetyStock: number;       // 안전재고 권고 수량
  reorderPoint: number;      // 재발주점 (ROP)
  strategyRecommendation: string;
}

/**
 * ABC-XYZ 복합 매트릭스 분류 및 안전재고 / ROP 자동 산출 엔진
 */
export function analyzeAbcXyz(item: ItemDemandData): AbcXyzAnalysisResult {
  const { itemCode, itemName, unitPrice, monthlyDemands, leadTimeDays } = item;

  const totalDemand = monthlyDemands.reduce((a, b) => a + b, 0);
  const totalAnnualValue = totalDemand * unitPrice;

  // 1. 평균 및 표준편차 계산
  const n = monthlyDemands.length || 1;
  const mean = totalDemand / n;
  const variance = monthlyDemands.reduce((sum, d) => sum + Math.pow(d - mean, 2), 0) / n;
  const stdDev = Math.sqrt(variance);

  // 2. 변동 계수 (CV = StdDev / Mean)
  const cv = mean > 0 ? Math.round((stdDev / mean) * 100) / 100 : 0;

  // 3. XYZ 분류
  let xyzClass: 'X' | 'Y' | 'Z' = 'X';
  if (cv > 1.0) {
    xyzClass = 'Z';
  } else if (cv > 0.5) {
    xyzClass = 'Y';
  }

  // 4. ABC 분류 (간이 가치 기준: 5000만원 이상 A, 1000만원 이상 B, 이하 C)
  let abcClass: 'A' | 'B' | 'C' = 'C';
  if (totalAnnualValue >= 50000000) {
    abcClass = 'A';
  } else if (totalAnnualValue >= 10000000) {
    abcClass = 'B';
  }

  const matrixCode = `${abcClass}${xyzClass}`;

  // 5. 일평균 수요 및 리드타임 안전재고 계산 (서비스 수준 95% Z = 1.65)
  const averageDailyDemand = Math.round((mean / 30) * 10) / 10;
  const dailyStdDev = stdDev / Math.sqrt(30);
  const zScore = 1.65; // 95% 서비스 신뢰도
  const safetyStock = Math.ceil(zScore * Math.sqrt(leadTimeDays) * dailyStdDev);

  // 6. 재발주점 (ROP = 리드타임 수요 + 안전재고)
  const reorderPoint = Math.ceil((averageDailyDemand * leadTimeDays) + safetyStock);

  let strategyRecommendation = '자동 발주 및 정기 보충 권장 품목';
  if (matrixCode === 'AX') {
    strategyRecommendation = 'JIT(적기공급) 및 VMI 연동, 안전재고 최소화 타이트 관리';
  } else if (matrixCode === 'AZ') {
    strategyRecommendation = '고가치 불규칙 수요: 수주 기반(Make-to-Order) 발주 및 안전재고 엄격 모니터링';
  } else if (matrixCode === 'CZ') {
    strategyRecommendation = '저가치 불규칙: 대량 일괄 구매(Bulk Order) 또는 아웃소싱';
  }

  return {
    itemCode,
    itemName,
    totalAnnualValue,
    abcClass,
    cv,
    xyzClass,
    matrixCode,
    averageDailyDemand,
    safetyStock,
    reorderPoint,
    strategyRecommendation,
  };
}
