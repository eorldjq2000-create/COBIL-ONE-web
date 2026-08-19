/**
 * ISO 2859-1 (ANSI/ASQ Z1.4) 정기 샘플링 검사 테이블 유틸리티
 * 일반 검사 수준 (Inspection Level I, II, III) 및 AQL (1.0%, 2.5%, 4.0%) 기준
 */

export type InspectionLevel = 'I' | 'II' | 'III';
export type AqlValue = 1.0 | 2.5 | 4.0;

export interface AqlSamplingResult {
  codeLetter: string;
  sampleSize: number;
  acceptNumber: number; // Ac (허용 불량 수)
  rejectNumber: number; // Re (불합격 불량 수)
}

// 1. 로트 크기(Lot Size) -> 샘플 문자(Code Letter) 매핑 (일반 검사 수준 I, II, III)
const LOT_SIZE_CODE_TABLE: Array<{
  min: number;
  max: number;
  levels: Record<InspectionLevel, string>;
}> = [
  { min: 2, max: 8, levels: { I: 'A', II: 'A', III: 'B' } },
  { min: 9, max: 15, levels: { I: 'A', II: 'B', III: 'C' } },
  { min: 16, max: 25, levels: { I: 'B', II: 'C', III: 'D' } },
  { min: 26, max: 50, levels: { I: 'C', II: 'D', III: 'E' } },
  { min: 51, max: 90, levels: { I: 'C', II: 'E', III: 'F' } },
  { min: 91, max: 150, levels: { I: 'D', II: 'F', III: 'G' } },
  { min: 151, max: 280, levels: { I: 'E', II: 'G', III: 'H' } },
  { min: 281, max: 500, levels: { I: 'F', II: 'H', III: 'J' } },
  { min: 501, max: 1200, levels: { I: 'G', II: 'J', III: 'K' } },
  { min: 1201, max: 3200, levels: { I: 'H', II: 'K', III: 'L' } },
  { min: 3201, max: 10000, levels: { I: 'J', II: 'L', III: 'M' } },
  { min: 10001, max: 35000, levels: { I: 'K', II: 'M', III: 'N' } },
  { min: 35001, max: 150000, levels: { I: 'L', II: 'N', III: 'P' } },
  { min: 150001, max: 500000, levels: { I: 'M', II: 'P', III: 'Q' } },
  { min: 500001, max: Infinity, levels: { I: 'N', II: 'Q', III: 'R' } },
];

// 2. 샘플 문자(Code Letter) -> 시료 크기(Sample Size) 및 AQL별 Ac/Re 매핑 (보통 검사 1회 샘플링)
const AQL_MASTER_TABLE: Record<
  string,
  {
    sampleSize: number;
    aql: Record<AqlValue, { ac: number; re: number }>;
  }
> = {
  A: { sampleSize: 2, aql: { 1.0: { ac: 0, re: 1 }, 2.5: { ac: 0, re: 1 }, 4.0: { ac: 0, re: 1 } } },
  B: { sampleSize: 3, aql: { 1.0: { ac: 0, re: 1 }, 2.5: { ac: 0, re: 1 }, 4.0: { ac: 0, re: 1 } } },
  C: { sampleSize: 5, aql: { 1.0: { ac: 0, re: 1 }, 2.5: { ac: 0, re: 1 }, 4.0: { ac: 0, re: 1 } } },
  D: { sampleSize: 8, aql: { 1.0: { ac: 0, re: 1 }, 2.5: { ac: 0, re: 1 }, 4.0: { ac: 0, re: 1 } } },
  E: { sampleSize: 13, aql: { 1.0: { ac: 0, re: 1 }, 2.5: { ac: 0, re: 1 }, 4.0: { ac: 1, re: 2 } } },
  F: { sampleSize: 20, aql: { 1.0: { ac: 0, re: 1 }, 2.5: { ac: 1, re: 2 }, 4.0: { ac: 1, re: 2 } } },
  G: { sampleSize: 32, aql: { 1.0: { ac: 1, re: 2 }, 2.5: { ac: 1, re: 2 }, 4.0: { ac: 2, re: 3 } } },
  H: { sampleSize: 50, aql: { 1.0: { ac: 1, re: 2 }, 2.5: { ac: 2, re: 3 }, 4.0: { ac: 3, re: 4 } } },
  J: { sampleSize: 80, aql: { 1.0: { ac: 2, re: 3 }, 2.5: { ac: 3, re: 4 }, 4.0: { ac: 5, re: 6 } } },
  K: { sampleSize: 125, aql: { 1.0: { ac: 3, re: 4 }, 2.5: { ac: 5, re: 6 }, 4.0: { ac: 7, re: 8 } } },
  L: { sampleSize: 200, aql: { 1.0: { ac: 5, re: 6 }, 2.5: { ac: 7, re: 8 }, 4.0: { ac: 10, re: 11 } } },
  M: { sampleSize: 315, aql: { 1.0: { ac: 7, re: 8 }, 2.5: { ac: 10, re: 11 }, 4.0: { ac: 14, re: 15 } } },
  N: { sampleSize: 500, aql: { 1.0: { ac: 10, re: 11 }, 2.5: { ac: 14, re: 15 }, 4.0: { ac: 21, re: 22 } } },
  P: { sampleSize: 800, aql: { 1.0: { ac: 14, re: 15 }, 2.5: { ac: 21, re: 22 }, 4.0: { ac: 21, re: 22 } } },
  Q: { sampleSize: 1250, aql: { 1.0: { ac: 21, re: 22 }, 2.5: { ac: 21, re: 22 }, 4.0: { ac: 21, re: 22 } } },
  R: { sampleSize: 2000, aql: { 1.0: { ac: 21, re: 22 }, 2.5: { ac: 21, re: 22 }, 4.0: { ac: 21, re: 22 } } },
};

/**
 * 로트 크기와 검사 수준, AQL 기준에 따른 ISO 2859-1 시료 크기 및 Ac/Re 판정 수치 조회
 */
export function getAqlSampleSize(
  lotSize: number,
  inspectionLevel: InspectionLevel = 'II',
  aqlValue: AqlValue = 2.5
): AqlSamplingResult {
  const safeLotSize = Math.max(2, Math.floor(lotSize || 0));

  const codeRow = LOT_SIZE_CODE_TABLE.find(
    (row) => safeLotSize >= row.min && safeLotSize <= row.max
  ) || LOT_SIZE_CODE_TABLE[LOT_SIZE_CODE_TABLE.length - 1];

  const codeLetter = codeRow.levels[inspectionLevel] || 'A';
  const tableData = AQL_MASTER_TABLE[codeLetter] || AQL_MASTER_TABLE['A'];
  const aqlData = tableData.aql[aqlValue] || tableData.aql[2.5];

  // 로트 크기보다 샘플 크기가 클 경우 로트 크기로 제한
  const actualSampleSize = Math.min(safeLotSize, tableData.sampleSize);

  return {
    codeLetter,
    sampleSize: actualSampleSize,
    acceptNumber: aqlData.ac,
    rejectNumber: aqlData.re,
  };
}
