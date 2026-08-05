export interface MboEvaluationScore {
  emp_id: string
  emp_name: string
  self_score: number // 자가 평가 (30%)
  manager_score: number // 부서장 평가 (40%)
  executive_score: number // 임원 평가 (30%)
}

export interface MboFinalResult {
  emp_id: string
  emp_name: string
  weighted_total_score: number
  grade: 'S' | 'A' | 'B' | 'C' | 'D'
}

/**
 * MBO 다면 고과 평가 (자가30%+부서장40%+임원30%) 연산 & 등급 캘리브레이션 엔진
 * - S등급: 90점 이상 (상위 10%)
 * - A등급: 80점 이상 (상위 30%)
 * - B등급: 70점 이상 (상위 80%)
 * - C등급: 60점 이상
 * - D등급: 60점 미만
 */
export function calculateMboGrades(evaluations: MboEvaluationScore[]): MboFinalResult[] {
  if (!evaluations || evaluations.length === 0) return []

  return evaluations.map((ev) => {
    const total = Math.round(
      ev.self_score * 0.3 + ev.manager_score * 0.4 + ev.executive_score * 0.3
    )

    let grade: MboFinalResult['grade'] = 'B'
    if (total >= 90) grade = 'S'
    else if (total >= 80) grade = 'A'
    else if (total >= 70) grade = 'B'
    else if (total >= 60) grade = 'C'
    else grade = 'D'

    return {
      emp_id: ev.emp_id,
      emp_name: ev.emp_name,
      weighted_total_score: total,
      grade,
    }
  })
}
