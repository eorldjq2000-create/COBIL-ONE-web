/**
 * Standard Korean Account Chart (더존/KcLep 표준 3자리 계정코드 체계)
 * Unified chart of accounts used across ledger, card classifier, OCR and seed defaults.
 */

export type AccountCategory = '자산' | '부채' | '자본' | '수익' | '비용';

export interface ChartAccount {
  id: string;
  code: string;
  name: string;
  category: AccountCategory;
}

export const ACCOUNT_CHART: ChartAccount[] = [
  // 자산 (9종)
  { id: '101', code: '101', name: '현금', category: '자산' },
  { id: '103', code: '103', name: '보통예금', category: '자산' },
  { id: '108', code: '108', name: '외상매출금', category: '자산' },
  { id: '109', code: '109', name: '대손충당금', category: '자산' },
  { id: '110', code: '110', name: '받을어음', category: '자산' },
  { id: '120', code: '120', name: '미수금', category: '자산' },
  { id: '135', code: '135', name: '부가세대급금', category: '자산' },
  { id: '146', code: '146', name: '상품', category: '자산' },
  { id: '212', code: '212', name: '비품', category: '자산' },
  { id: '213', code: '213', name: '감가상각누계액', category: '자산' },

  // 부채 (6종)
  { id: '251', code: '251', name: '외상매입금', category: '부채' },
  { id: '252', code: '252', name: '지급어음', category: '부채' },
  { id: '253', code: '253', name: '미지급금', category: '부채' },
  { id: '254', code: '254', name: '예수금', category: '부채' },
  { id: '255', code: '255', name: '부가세예수금', category: '부채' },
  { id: '260', code: '260', name: '단기차입금', category: '부채' },
  { id: '295', code: '295', name: '퇴직급여충당부채', category: '부채' },

  // 자본 (2종)
  { id: '331', code: '331', name: '자본금', category: '자본' },
  { id: '375', code: '375', name: '이월이익잉여금', category: '자본' },

  // 수익 (4종)
  { id: '401', code: '401', name: '상품매출', category: '수익' },
  { id: '901', code: '901', name: '이자수익', category: '수익' },
  { id: '907', code: '907', name: '외환차익', category: '수익' },
  { id: '914', code: '914', name: '유형자산처분이익', category: '수익' },

  // 비용 (20종)
  { id: '801', code: '801', name: '급여', category: '비용' },
  { id: '806', code: '806', name: '퇴직급여', category: '비용' },
  { id: '811', code: '811', name: '복리후생비', category: '비용' },
  { id: '812', code: '812', name: '여비교통비', category: '비용' },
  { id: '813', code: '813', name: '접대비', category: '비용' },
  { id: '814', code: '814', name: '통신비', category: '비용' },
  { id: '815', code: '815', name: '수도광열비', category: '비용' },
  { id: '817', code: '817', name: '세금과공과', category: '비용' },
  { id: '818', code: '818', name: '감가상각비', category: '비용' },
  { id: '819', code: '819', name: '지급임차료', category: '비용' },
  { id: '820', code: '820', name: '수선비', category: '비용' },
  { id: '822', code: '822', name: '차량유지비', category: '비용' },
  { id: '826', code: '826', name: '도서인쇄비', category: '비용' },
  { id: '830', code: '830', name: '소모품비', category: '비용' },
  { id: '831', code: '831', name: '수수료비용', category: '비용' },
  { id: '833', code: '833', name: '광고선전비', category: '비용' },
  { id: '835', code: '835', name: '대손상각비', category: '비용' },
  { id: '848', code: '848', name: '잡비', category: '비용' },
  { id: '952', code: '952', name: '외환차손', category: '비용' },
  { id: '954', code: '954', name: '유형자산처분손실', category: '비용' },
];

export function findAccount(code: string): ChartAccount | undefined {
  return ACCOUNT_CHART.find((account) => account.code === code);
}
