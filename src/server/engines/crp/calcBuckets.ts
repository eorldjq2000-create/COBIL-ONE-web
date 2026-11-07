import { CrpInputError, type CrpOptions } from './types';

const DAY_MS = 86400000;
export function validDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

// Source: src/lib/production/crp/crpEngine.ts:11-67.
// Dates represent KST civil days. UTC arithmetic avoids host timezone/DST shifts.
export function calcBuckets(options: CrpOptions) {
  const { start_date: start, end_date: end, bucket_type: type, utilization_rate: rate } = options;
  if (!validDate(start) || !validDate(end) || start > end ||
      !['DAY', 'WEEK'].includes(type) || !Number.isInteger(rate) || rate < 0 || rate > 100) {
    throw new CrpInputError();
  }
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  if ((last.getTime() - first.getTime()) / DAY_MS > 365) throw new CrpInputError();
  if (type === 'WEEK') first.setUTCDate(first.getUTCDate() - (first.getUTCDay() + 6) % 7);
  const buckets = [];
  for (let time = first.getTime(); time <= last.getTime(); time += DAY_MS * (type === 'DAY' ? 1 : 7)) {
    const date = new Date(time);
    const bucketEnd = new Date(time + DAY_MS * (type === 'DAY' ? 0 : 6));
    if (!validDate(isoDate(bucketEnd))) throw new CrpInputError();
    let bucket = isoDate(date);
    if (type === 'WEEK') {
      const thursday = new Date(time + 3 * DAY_MS);
      const year = thursday.getUTCFullYear();
      const jan4 = new Date(Date.UTC(year, 0, 4));
      jan4.setUTCDate(jan4.getUTCDate() - (jan4.getUTCDay() + 6) % 7);
      const week = 1 + Math.round((time - jan4.getTime()) / (7 * DAY_MS));
      bucket = `${year}-W${String(week).padStart(2, '0')}`;
    }
    buckets.push({ bucket, start: isoDate(date), end: isoDate(bucketEnd),
      working_days: type === 'WEEK' ? 5 : [0, 6].includes(date.getUTCDay()) ? 0 : 1 });
  }
  return buckets;
}
