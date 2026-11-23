import type { GrantJudgement } from '@/lib/hr/leaveAttendanceGrants';
import type { AttendanceFlag } from './attendanceInput';
import { grantHours } from './grants';

/** 판정 스냅샷 경고(0074 flags 열과 같은 목록) */
export type SnapshotFlag = AttendanceFlag | 'UNVERIFIED' | 'PENDING_LEAVE';
export interface PendingLeave { starts_on: string; ends_on: string }
/** leave_entitlement_check 한 행(0074 열) */
export interface SnapshotRow {
  basis: string; grant_date: string; expire_date: string; granted_hours: number; status: 'FINAL' | 'PROVISIONAL';
  reason: string | null; period_start: string | null; scheduled_days: number | null; excluded_days: number | null;
  attended_days: number | null; perfect_months: number | null; absent_dates: string[]; flags: SnapshotFlag[]; effective_from: string;
}
/** 이 경고가 있으면 확정하지 않는다(SPEC §9) */
const HOLD = new Set<SnapshotFlag>(['DATA_ERROR', 'HOLIDAYS_UNAVAILABLE', 'PENDING_LEAVE']);

/** 판정 하나를 스냅샷 행으로. FINAL 은 부여일 다음 날부터, 보류 경고가 없을 때만. 판정 밖 부여는 바로 FINAL */
export function snapshotRow(j: GrantJudgement, today: string, effectiveFrom: string, attendanceFlags: AttendanceFlag[],
  pending: PendingLeave[]): SnapshotRow {
  const flags = new Set<SnapshotFlag>();
  const start = j.periodStart;
  if (j.judged && start !== null) {
    for (const f of attendanceFlags) flags.add(f);
    for (const w of j.tally?.warnings ?? []) flags.add(w);
    if (pending.some((p) => p.ends_on >= start && p.starts_on < j.source.grantDate)) flags.add('PENDING_LEAVE');
  }
  const final = !j.judged || (today > j.source.grantDate && ![...flags].some((f) => HOLD.has(f)));
  const tally = j.tally;
  return {
    basis: (j.grant ?? j.source).basis,
    grant_date: j.source.grantDate,
    expire_date: j.source.expireDate,
    granted_hours: j.grant ? grantHours(j.grant) : 0,
    status: final ? 'FINAL' : 'PROVISIONAL',
    reason: j.reason,
    period_start: j.periodStart,
    scheduled_days: tally ? tally.scheduledTotal : null,
    excluded_days: tally ? tally.excluded : null,
    attended_days: tally ? tally.attended : null,
    perfect_months: j.perfectMonths,
    absent_dates: tally ? tally.absentDates : [],
    flags: [...flags].sort(),
    effective_from: effectiveFrom,
  };
}

/** 판정 스냅샷 열 14개(0074) — INSERT·UPDATE 의 열 이름과 값 순서를 이 목록 하나에서 만든다(완성점검 M16) */
const SNAPSHOT_KEYS = ['basis', 'grant_date', 'expire_date', 'granted_hours', 'status', 'reason', 'period_start', 'scheduled_days',
  'excluded_days', 'attended_days', 'perfect_months', 'absent_dates', 'flags', 'effective_from'] as const satisfies readonly (keyof SnapshotRow)[];
export const SNAPSHOT_COLS = SNAPSHOT_KEYS.join(', ');
export function snapshotValues(s: SnapshotRow): unknown[] {
  return SNAPSHOT_KEYS.map((k) => s[k]);
}


/** 판정 기간의 달(YYYY-MM) — 시작 달부터 부여일 전날의 달까지 */
export function judgementMonths(periodStart: string, grantDate: string): string[] {
  const end = new Date(`${grantDate}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  const last = end.toISOString().slice(0, 7);
  const out: string[] = [];
  let [y, m] = periodStart.slice(0, 7).split('-').map(Number);
  for (let ym = periodStart.slice(0, 7); ym <= last; ym = `${y}-${String(m).padStart(2, '0')}`) {
    out.push(ym);
    m += 1;
    if (m === 13) { m = 1; y += 1; }
  }
  return out;
}

/** 근태·급여 마감을 쓰는 회사(마감 월이 하나라도 있음)는 판정 기간의 모든 달이 마감된 뒤에만 FINAL 이다(완성점검 M3).
 * 마감을 안 쓰는 회사·판정 밖 부여는 그대로 — 마감 뒤 출퇴근 정정이 FINAL 을 어긋나게 하지 않도록 */
export function holdUntilClosed(row: SnapshotRow, judged: boolean, closedMonths: ReadonlySet<string>): SnapshotRow {
  if (!judged || row.status !== 'FINAL' || row.period_start === null || closedMonths.size === 0) return row;
  return judgementMonths(row.period_start, row.grant_date).every((ym) => closedMonths.has(ym)) ? row : { ...row, status: 'PROVISIONAL' };
}
