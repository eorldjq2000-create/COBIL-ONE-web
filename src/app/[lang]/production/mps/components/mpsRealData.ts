import { SalesOrderDemand, ProductionLineCapacity } from '@/lib/production/mpsEngine';
import { MoldSafeguardInput } from '@/lib/production/moldMaintenanceSafeguard';

export interface ParseDemandsResult {
  validDemands: SalesOrderDemand[];
  excludedCount: number;
}

/**
 * 수주 목록에서 유효한 수주만 파싱하고 유효하지 않은 수주(수량 0 이하/누락 또는 품목코드 누락)를 제외
 */
export function filterAndParseDemands(rawOrders: any[]): ParseDemandsResult {
  if (!Array.isArray(rawOrders) || rawOrders.length === 0) {
    return { validDemands: [], excludedCount: 0 };
  }

  const validDemands: SalesOrderDemand[] = [];
  let excludedCount = 0;

  for (const doc of rawOrders) {
    const data = (typeof doc?.data === 'function') ? doc.data() : (doc || {});
    const id = doc.id || data.id || data.order_id || '';

    const rawCode = data.item_code || data.product_name;
    const itemCode = typeof rawCode === 'string' ? rawCode.trim() : '';

    const rawQty = data.qty !== undefined ? data.qty : data.quantity;
    const qty = typeof rawQty === 'number' ? rawQty : Number(rawQty);

    if (!itemCode || isNaN(qty) || qty <= 0) {
      excludedCount += 1;
      continue;
    }

    const dueDate = data.due_date || data.delivery_date || '';

    validDemands.push({
      order_id: String(id),
      item_code: itemCode,
      qty,
      due_date: String(dueDate),
    });
  }

  return { validDemands, excludedCount };
}

/**
 * 설비 목록에서 시간당 생산량(hourly_output_qty > 0)이 설정된 라인만 추출
 */
export function extractProductionLines(equipments: any[]): ProductionLineCapacity[] {
  if (!Array.isArray(equipments) || equipments.length === 0) {
    return [];
  }

  const lines: ProductionLineCapacity[] = [];

  for (const eq of equipments) {
    const hourly = Number(eq.hourly_output_qty);
    if (isNaN(hourly) || hourly <= 0) {
      continue;
    }

    const maxHoursRaw = Number(eq.max_hours_per_day);
    const maxHours = (!isNaN(maxHoursRaw) && maxHoursRaw > 0) ? maxHoursRaw : 8;

    lines.push({
      line_id: String(eq.id || eq.line_id || eq.equipment_id || `LINE-${lines.length + 1}`),
      line_name: String(eq.name || eq.line_name || eq.equipment_name || eq.id || `생산라인 ${lines.length + 1}`),
      max_hours_per_day: maxHours,
      hourly_output_qty: hourly,
    });
  }

  return lines;
}

/**
 * 설비 목록에서 보증 한도(max_shots > 0)가 등록된 금형 설비 데이터 추출 (없으면 null)
 */
export function getPrimaryMoldData(equipments: any[]): MoldSafeguardInput | null {
  if (!Array.isArray(equipments) || equipments.length === 0) {
    return null;
  }

  const eq = equipments.find((e) => {
    const max = Number(e.max_shots || e.max_stamping_limit || 0);
    return !isNaN(max) && max > 0;
  });

  if (!eq) {
    return null;
  }

  const maxShots = Number(eq.max_shots || eq.max_stamping_limit || 0);
  const currentShots = Math.max(0, Number(eq.current_shots || eq.accumulated_stamping_count || 0));

  return {
    equipmentId: String(eq.id || eq.equipment_id || 'MOLD-01'),
    equipmentName: String(eq.name || eq.equipment_name || '금형 설비'),
    currentShots,
    maxShots,
  };
}
