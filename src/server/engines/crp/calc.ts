import { calcBuckets, validDate } from './calcBuckets';
import { checkedMinutes, decimal, roundHalfUp } from './calcDecimal';
import { CrpInputError, type CrpCell, type CrpInput } from './types';

// Source: src/lib/production/crp/crpEngine.ts:69-194 (loadByBucket).
// Preserve per-operation minute rounding, 5-day weeks and utilization thresholds.
export function calcCrp(input: CrpInput): CrpCell[] {
  const buckets = calcBuckets(input);
  if (input.plans.length > 5000 || input.operations.length > 10000 ||
      input.capacities.length * buckets.length > 100000) throw new CrpInputError();
  const cells = new Map<string, CrpCell>();
  const centerIds = new Set<string>();
  for (const center of input.capacities) {
    if (centerIds.has(center.id) || !Number.isSafeInteger(center.equipment_count) ||
        center.equipment_count < 0 || center.equipment_count > 100000) throw new CrpInputError();
    centerIds.add(center.id);
    const hours = decimal(center.daily_hours, 4);
    if (hours > BigInt(240000)) throw new CrpInputError();
    for (const bucket of buckets) {
      const capacity = roundHalfUp(hours * BigInt(60) * BigInt(center.equipment_count) *
        BigInt(bucket.working_days) * BigInt(input.utilization_rate), BigInt(1000000));
      cells.set(`${center.id}/${bucket.start}`, {
        work_center_id: center.id, bucket_date: bucket.start, bucket_end: bucket.end,
        bucket: bucket.bucket, capacity_minutes: checkedMinutes(capacity), load_minutes: '0',
        utilization_pct: '0', status: 'NORMAL', overloaded: false,
      });
    }
  }
  for (const operation of input.operations) {
    if (!centerIds.has(operation.work_center_id)) throw new CrpInputError();
    decimal(operation.setup_minutes, 4);
    decimal(operation.run_minutes, 4);
  }
  const planIds = new Set<string>();
  for (const plan of input.plans) {
    if (planIds.has(plan.id) || !validDate(plan.scheduled_date)) throw new CrpInputError();
    planIds.add(plan.id);
    const quantity = decimal(plan.quantity, 6);
    const operations = input.operations.filter((op) => op.routing_id === plan.routing_id);
    if (!operations.length) throw new CrpInputError();
    const bucket = buckets.find((b) => plan.scheduled_date >= b.start && plan.scheduled_date <= b.end) ||
      (plan.scheduled_date < buckets[0].start ? buckets[0] : buckets[buckets.length - 1]);
    for (const op of operations) {
      const load = quantity === BigInt(0) ? BigInt(0) : roundHalfUp(
        decimal(op.setup_minutes, 4) * BigInt(1000000) + quantity * decimal(op.run_minutes, 4),
        BigInt(10000000000));
      const cell = cells.get(`${op.work_center_id}/${bucket.start}`)!;
      cell.load_minutes = checkedMinutes(BigInt(cell.load_minutes) + load);
    }
  }
  return [...cells.values()].map((cell) => {
    const load = BigInt(cell.load_minutes);
    const capacity = BigInt(cell.capacity_minutes);
    const util = capacity > BigInt(0) ? roundHalfUp(load * BigInt(100), capacity) :
      load > BigInt(0) ? BigInt(999) : BigInt(0);
    return { ...cell, utilization_pct: util.toString(), overloaded: load > capacity,
      status: util > BigInt(100) ? 'OVERLOAD' : util > BigInt(80) ? 'WARNING' : 'NORMAL' };
  });
}
