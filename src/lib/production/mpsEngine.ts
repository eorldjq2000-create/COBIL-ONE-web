export interface SalesOrderDemand {
  order_id: string
  item_code: string
  qty: number
  due_date: string // "2026-08-15"
}

export interface ProductionLineCapacity {
  line_id: string
  line_name: string
  max_hours_per_day: number // 예: 16시간
  hourly_output_qty: number // 시간당 생산 수량 (예: 50개)
}

export interface MpsScheduledPlan {
  plan_id: string
  line_id: string
  item_code: string
  scheduled_qty: number
  scheduled_date: string
  required_hours: number
  is_capacity_over: boolean
}

/**
 * 수주 납기일 vs 공장 생산 라인 캐파(Capacity) 자동 분배 연산 엔진
 */
export function calculateMpsSchedule(
  demands: SalesOrderDemand[],
  lines: ProductionLineCapacity[]
): MpsScheduledPlan[] {
  const plans: MpsScheduledPlan[] = []

  if (!demands || demands.length === 0 || !lines || lines.length === 0) {
    return plans
  }

  const primaryLine = lines[0]
  const dailyMaxQty = primaryLine.max_hours_per_day * primaryLine.hourly_output_qty

  demands.forEach((demand, idx) => {
    const requiredHours = demand.qty / primaryLine.hourly_output_qty
    const isOver = demand.qty > dailyMaxQty

    plans.push({
      plan_id: `MPS-${demand.order_id.slice(0, 8)}-${idx + 1}`,
      line_id: primaryLine.line_id,
      item_code: demand.item_code,
      scheduled_qty: demand.qty,
      scheduled_date: demand.due_date,
      required_hours: Math.round(requiredHours * 10) / 10,
      is_capacity_over: isOver,
    })
  })

  return plans
}
