export interface EquipmentMold {
  mold_id: string
  mold_name: string
  line_id: string
  accumulated_stamping_count: number // 누적 타발수
  max_stamping_limit: number // 최대 한도 타발수 (예: 500,000회)
  status: 'NORMAL' | 'MAINTENANCE_REQUIRED' | 'REPLACE_REQUIRED'
  wear_percent: number // 마모율 %
}

/**
 * 금형 누적 타발수 및 마모율(Wear Percent) / 예방 보전 상태 연산
 */
export function calculateMoldStatus(
  currentCount: number,
  additionalCount: number,
  maxLimit: number
): { newCount: number; wearPercent: number; status: EquipmentMold['status'] } {
  const newCount = currentCount + additionalCount
  const wearPercent = Math.min(100, Math.round((newCount / maxLimit) * 100))

  let status: EquipmentMold['status'] = 'NORMAL'
  if (wearPercent >= 100) {
    status = 'REPLACE_REQUIRED'
  } else if (wearPercent >= 85) {
    status = 'MAINTENANCE_REQUIRED'
  }

  return { newCount, wearPercent, status }
}
