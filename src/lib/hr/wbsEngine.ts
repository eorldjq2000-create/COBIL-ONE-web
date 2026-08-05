export interface WbsManHourTask {
  task_id: string
  task_name: string
  project_code: string
  assigned_emp_id: string
  logged_hours: number // 실투입 공수 (Hours)
  hourly_rate: number // 시급 (KRW)
}

export interface WbsLaborCostResult {
  task_id: string
  task_name: string
  logged_hours: number
  total_labor_cost: number // 투입 노무비
}

/**
 * 프로젝트 WBS 실공수(Man-Hour) 기입 & 직무 노무비 연산기
 */
export function calculateWbsLaborCost(tasks: WbsManHourTask[]): WbsLaborCostResult[] {
  if (!tasks || tasks.length === 0) return []

  return tasks.map((t) => ({
    task_id: t.task_id,
    task_name: t.task_name,
    logged_hours: t.logged_hours,
    total_labor_cost: t.logged_hours * t.hourly_rate,
  }))
}
