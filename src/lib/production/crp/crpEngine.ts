import {
  CrpBucketType,
  CrpPlanItem,
  CrpRoutingStep,
  WorkCenterCapacityInput,
  CrpCalculationResult,
  CrpHeatmapCell,
  MissingStandardHourItem,
} from './types';

export function getIsoWeekString(date: Date): { bucket: string; label: string } {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.getTime();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay() + 7) % 7));
  }
  const weekNo = 1 + Math.ceil((firstThursday - target.getTime()) / 604800000);
  const year = new Date(firstThursday).getUTCFullYear();
  const label = `W${String(weekNo).padStart(2, '0')}`;
  return { bucket: `${year}-${label}`, label };
}

export function generateBuckets(startDateStr: string, endDateStr: string, bucketType: CrpBucketType) {
  const start = new Date(startDateStr);
  const end = new Date(endDateStr);
  const list: Array<{ bucket: string; label: string; start: string; end: string }> = [];

  if (bucketType === 'DAY') {
    const curr = new Date(start);
    while (curr <= end) {
      const yyyy = curr.getFullYear();
      const mm = String(curr.getMonth() + 1).padStart(2, '0');
      const dd = String(curr.getDate()).padStart(2, '0');
      const dStr = `${yyyy}-${mm}-${dd}`;
      list.push({ bucket: dStr, label: `${mm}-${dd}`, start: dStr, end: dStr });
      curr.setDate(curr.getDate() + 1);
    }
    return list;
  }

  // WEEK bucket: align to Monday
  const curr = new Date(start);
  const day = curr.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  curr.setDate(curr.getDate() + diff);

  const seenBuckets = new Set<string>();
  while (curr <= end || list.length === 0) {
    const monday = new Date(curr);
    const sunday = new Date(curr);
    sunday.setDate(sunday.getDate() + 6);

    const mStr = monday.toISOString().slice(0, 10);
    const sStr = sunday.toISOString().slice(0, 10);
    const { bucket, label } = getIsoWeekString(monday);

    if (!seenBuckets.has(bucket)) {
      seenBuckets.add(bucket);
      list.push({ bucket, label, start: mStr, end: sStr });
    }
    curr.setDate(curr.getDate() + 7);
  }
  return list;
}

export function loadByBucket(
  plans: CrpPlanItem[],
  routings: CrpRoutingStep[],
  capacities: Record<string, WorkCenterCapacityInput>,
  options: {
    startDate: string;
    endDate: string;
    bucketType?: CrpBucketType;
    utilizationRate?: number; // e.g. 85
  }
): CrpCalculationResult {
  const bucketType = options.bucketType || 'WEEK';
  const utilRate = options.utilizationRate ?? 85;
  const buckets = generateBuckets(options.startDate, options.endDate, bucketType);

  // Discover all workcenters
  const workcenterSet = new Set<string>();
  routings.forEach((r) => workcenterSet.add(r.stationName || r.workcenter || '기본공정'));
  Object.keys(capacities).forEach((wc) => workcenterSet.add(wc));
  if (workcenterSet.size === 0) workcenterSet.add('기본공정');
  const workcenters = Array.from(workcenterSet);

  const missingList: MissingStandardHourItem[] = [];
  const missingKeys = new Set<string>();

  // Initialize load and cell map: key = `${workcenter}__${bucket}`
  const cellMap = new Map<string, CrpHeatmapCell>();
  for (const wc of workcenters) {
    for (const b of buckets) {
      const key = `${wc}__${b.bucket}`;
      // Calculate capacity in minutes
      const capInput = capacities[wc] || { workcenter: wc, equipment_count: 1, daily_hours: 8 };
      let capacityMin = 0;
      if (bucketType === 'DAY') {
        const d = new Date(b.start).getDay();
        const isWeekend = d === 0 || d === 6;
        const hours = isWeekend ? 0 : (capInput.daily_hours ?? 8);
        capacityMin = Math.round(hours * 60 * (capInput.equipment_count || 1) * (utilRate / 100));
      } else {
        const hours = capInput.daily_hours ?? 8;
        const workingDays = 5; // Mon-Fri
        capacityMin = Math.round(workingDays * hours * 60 * (capInput.equipment_count || 1) * (utilRate / 100));
      }

      cellMap.set(key, {
        workcenter: wc,
        bucket: b.bucket,
        bucket_label: b.label,
        start_date: b.start,
        end_date: b.end,
        load_min: 0,
        capacity_min: capacityMin,
        util: 0,
        status: 'NORMAL',
        contributing_orders: [],
      });
    }
  }

  // Distribute plans into buckets
  for (const plan of plans) {
    const itemKey = plan.item_code || plan.product_name || plan.item_name || '';
    const dateStr = plan.scheduled_date || options.startDate;
    const planDate = new Date(dateStr);

    // Find bucket
    let targetBucket = buckets.find((b) => dateStr >= b.start && dateStr <= b.end);
    if (!targetBucket && buckets.length > 0) {
      if (dateStr < buckets[0].start) targetBucket = buckets[0];
      else targetBucket = buckets[buckets.length - 1];
    }
    if (!targetBucket) continue;

    const matchedSteps = routings.filter((r) => r.item === itemKey);
    for (const step of matchedSteps) {
      const wc = step.stationName || step.workcenter || '기본공정';
      const hours = step.standard_hours;
      if (hours === undefined || hours === null || hours <= 0) {
        const missKey = `${itemKey}__${wc}`;
        if (!missingKeys.has(missKey)) {
          missingKeys.add(missKey);
          missingList.push({ item: itemKey, station_name: wc, reason: '표준시간 미설정 (0분 처리)' });
        }
        continue;
      }

      const loadMin = Math.round(plan.quantity * hours * 60);
      const key = `${wc}__${targetBucket.bucket}`;
      const cell = cellMap.get(key);
      if (cell) {
        cell.load_min += loadMin;
        cell.contributing_orders.push({
          order_id: plan.id,
          item_name: plan.item_name || plan.product_name || itemKey,
          qty: plan.quantity,
          load_min: loadMin,
        });
      }
    }
  }

  // Calculate util & status for each cell
  const heatmap: CrpHeatmapCell[] = [];
  for (const cell of cellMap.values()) {
    if (cell.capacity_min > 0) {
      cell.util = Math.round((cell.load_min / cell.capacity_min) * 100);
    } else {
      cell.util = cell.load_min > 0 ? 999 : 0;
    }

    if (cell.util > 100) cell.status = 'OVERLOAD';
    else if (cell.util > 80) cell.status = 'WARNING';
    else cell.status = 'NORMAL';

    heatmap.push(cell);
  }

  return {
    bucket_type: bucketType,
    utilization_rate: utilRate,
    workcenters,
    buckets: buckets.map((b) => b.bucket),
    heatmap,
    missing_standard_hours: missingList,
  };
}
