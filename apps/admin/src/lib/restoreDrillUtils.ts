import { z } from 'zod';
import { toKstDate } from '@/lib/kst';

export const RESTORE_CHECKLIST_STEPS = [
  '① 최신 백업 선택',
  '② 시험 프로젝트로 import',
  '③ 샘플 회사 1곳 데이터 건수 대조',
  '④ 소요 시간 기록',
  '⑤ 시험 프로젝트 정리',
] as const;

export const restoreDrillSchema = z.object({
  quarter: z.string().regex(/^\d{4}Q[1-4]$/, '올바른 분기 형식이 아닙니다 (예: 2026Q4)'),
  scope: z.string().min(1, '복원 대상 범위를 입력하세요'),
  target_project: z.string().min(1, '시험 대상 프로젝트를 입력하세요'),
  duration_min: z.number().int().min(1, '소요 시간은 1분 이상이어야 합니다'),
  result: z.enum(['OK', 'PARTIAL', 'FAIL'], {
    message: '결과는 OK, PARTIAL, FAIL 중 하나여야 합니다',
  }),
  notes: z.string().min(1, '점검 내용 및 특이사항을 입력하세요'),
  evidence_url: z.string().optional().nullable(),
  checklist: z.array(z.boolean()).length(5, '5단계 체크리스트를 모두 확인해야 합니다').refine(
    (arr) => arr.every(Boolean),
    '5개 점검 항목이 모두 완료되어야 기록할 수 있습니다'
  ),
});

export type RestoreDrillInput = z.infer<typeof restoreDrillSchema>;

/**
 * KST 기준 날짜의 분기를 반환한다 (예: 2026Q4).
 */
export function getKstQuarter(inputDate: Date | string | number = new Date()): string {
  const d = toKstDate(inputDate) || new Date();
  // KST 시간 기준으로 연도와 월 추출
  const kstYear = d.toLocaleDateString('en-US', { timeZone: 'Asia/Seoul', year: 'numeric' });
  const kstMonth = parseInt(
    d.toLocaleDateString('en-US', { timeZone: 'Asia/Seoul', month: 'numeric' }),
    10
  );

  const quarter = Math.ceil(kstMonth / 3);
  return `${kstYear}Q${quarter}`;
}

/**
 * 주어진 분기의 KST 기준 종료 시각을 반환한다.
 */
export function getQuarterEndKst(quarterStr: string): Date {
  const match = quarterStr.match(/^(\d{4})Q([1-4])$/);
  if (!match) {
    throw new Error(`잘못된 분기 형식입니다: ${quarterStr}`);
  }
  const year = parseInt(match[1], 10);
  const quarter = parseInt(match[2], 10);

  // 분기 종료 월(3, 6, 9, 12)의 마지막 날
  const endMonth = quarter * 3; // 3, 6, 9, 12
  const lastDay = endMonth === 3 || endMonth === 12 ? 31 : 30;

  // KST 23:59:59.999는 UTC 기준 당일 14:59:59.999
  const isoString = `${year}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}T23:59:59.999+09:00`;
  return new Date(isoString);
}

/**
 * 분기 복구 연습 경고 필요 여부 판정:
 * 이번 분기에 아직 복구 연습 기록이 없고, 분기 종료까지 30일 이내로 남은 경우 경고.
 */
export function isDrillWarningNeeded(
  drillsInCurrentQuarter: number,
  currentQuarterStr: string,
  now: Date = new Date()
): { warning: boolean; daysLeft: number } {
  const quarterEnd = getQuarterEndKst(currentQuarterStr);
  const diffMs = quarterEnd.getTime() - now.getTime();
  const daysLeft = Math.max(0, Math.ceil(diffMs / (24 * 60 * 60 * 1000)));

  if (drillsInCurrentQuarter > 0) {
    return { warning: false, daysLeft };
  }

  // 아직 이번 분기 연습이 없고 30일 이내 남음
  const warning = daysLeft <= 30;
  return { warning, daysLeft };
}
