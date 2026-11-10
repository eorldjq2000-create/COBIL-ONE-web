// src/lib/audit/accessLogSeal.ts:15-21 과 같은 값 — 그 파일은 firebase-admin 을 import 해서 여기서 import 하지 않는다
export const ACCESS_ANOMALY_RULES = {
  heavyEventsPerDay: 500,
  offHoursFrom: 22,
  offHoursTo: 7,
} as const;

export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

import { HttpError } from '@/server/http/errors';

export function validateDateRange(from: string, to: string): void {
  if (!DATE_ONLY.test(from) || !DATE_ONLY.test(to)) {
    throw new HttpError(400, 'INVALID_RANGE', '조회 기간이 올바르지 않습니다');
  }
  if (to < from) {
    throw new HttpError(400, 'INVALID_RANGE', '조회 기간이 올바르지 않습니다');
  }
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    throw new HttpError(400, 'INVALID_RANGE', '조회 기간이 올바르지 않습니다');
  }
  const diffDays = Math.round((toMs - fromMs) / (86400 * 1000)) + 1;
  if (diffDays > 92 || diffDays < 1) {
    throw new HttpError(400, 'INVALID_RANGE', '조회 기간이 올바르지 않습니다');
  }
}

export function toKstRangeBounds(from?: string, to?: string): { from?: string; to?: string } {
  return {
    from: from && DATE_ONLY.test(from) ? `${from}T00:00:00+09:00` : from,
    to: to && DATE_ONLY.test(to) ? `${to}T23:59:59.999+09:00` : to,
  };
}

export interface AccessDaySummary {
  date: string;
  count: number;
  status: 'OK' | 'NO_RECORDS' | 'EMPTY';
}

export interface AccessAnomaly {
  type: 'OFF_HOURS' | 'HEAVY_ACCESS' | 'DOWNLOAD';
  date: string;
  uid: string | null;
  count: number;
}

export async function summarizeAccessLogs(
  client: { query: (text: string, params?: any[]) => Promise<any> },
  companyId: string,
  from: string,
  to: string
): Promise<{
  days: AccessDaySummary[];
  anomalies: AccessAnomaly[];
}> {
  const daysSql = `
    WITH dates AS (
      SELECT d::date AS dt,
             extract(isodow from d)::int AS dow
      FROM generate_series($2::date, $3::date, interval '1 day') d
    ),
    counts AS (
      SELECT (occurred_at at time zone 'Asia/Seoul')::date AS dt,
             count(*)::int AS cnt
      FROM app.access_log
      WHERE company_id = $1
        AND occurred_at >= ($2::date)::timestamp at time zone 'Asia/Seoul'
        AND occurred_at < ($3::date + 1)::timestamp at time zone 'Asia/Seoul'
      GROUP BY (occurred_at at time zone 'Asia/Seoul')::date
    )
    SELECT
      to_char(dates.dt, 'YYYY-MM-DD') AS date,
      coalesce(counts.cnt, 0)::int AS count,
      CASE
        WHEN coalesce(counts.cnt, 0) > 0 THEN 'OK'
        WHEN dates.dt < (clock_timestamp() at time zone 'Asia/Seoul')::date AND dates.dow BETWEEN 1 AND 5 THEN 'NO_RECORDS'
        ELSE 'EMPTY'
      END AS status
    FROM dates
    LEFT JOIN counts ON dates.dt = counts.dt
    ORDER BY dates.dt ASC
  `;

  const offHoursSql = `
    SELECT
      'OFF_HOURS'::text AS type,
      to_char((occurred_at at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD') AS date,
      actor_id::text AS uid,
      count(*)::int AS count
    FROM app.access_log
    WHERE company_id = $1
      AND occurred_at >= ($2::date)::timestamp at time zone 'Asia/Seoul'
      AND occurred_at < ($3::date + 1)::timestamp at time zone 'Asia/Seoul'
      AND (
        extract(isodow from (occurred_at at time zone 'Asia/Seoul')) in (6, 7)
        OR extract(hour from (occurred_at at time zone 'Asia/Seoul')) >= $4
        OR extract(hour from (occurred_at at time zone 'Asia/Seoul')) < $5
      )
    GROUP BY (occurred_at at time zone 'Asia/Seoul')::date, actor_id
    HAVING count(*) > 0
  `;

  const heavyAccessSql = `
    SELECT
      'HEAVY_ACCESS'::text AS type,
      to_char((occurred_at at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD') AS date,
      actor_id::text AS uid,
      count(*)::int AS count
    FROM app.access_log
    WHERE company_id = $1
      AND occurred_at >= ($2::date)::timestamp at time zone 'Asia/Seoul'
      AND occurred_at < ($3::date + 1)::timestamp at time zone 'Asia/Seoul'
    GROUP BY (occurred_at at time zone 'Asia/Seoul')::date, actor_id
    HAVING count(*) > $4
  `;

  const downloadSql = `
    SELECT
      'DOWNLOAD'::text AS type,
      to_char((occurred_at at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD') AS date,
      actor_id::text AS uid,
      count(*)::int AS count
    FROM app.audit_event
    WHERE company_id = $1
      AND action = 'EXPORT_DOWNLOAD'
      AND occurred_at >= ($2::date)::timestamp at time zone 'Asia/Seoul'
      AND occurred_at < ($3::date + 1)::timestamp at time zone 'Asia/Seoul'
    GROUP BY (occurred_at at time zone 'Asia/Seoul')::date, actor_id
  `;

  const [daysRes, offHoursRes, heavyRes, downloadRes] = await Promise.all([
    client.query(daysSql, [companyId, from, to]),
    client.query(offHoursSql, [companyId, from, to, ACCESS_ANOMALY_RULES.offHoursFrom, ACCESS_ANOMALY_RULES.offHoursTo]),
    client.query(heavyAccessSql, [companyId, from, to, ACCESS_ANOMALY_RULES.heavyEventsPerDay]),
    client.query(downloadSql, [companyId, from, to]),
  ]);

  const days: AccessDaySummary[] = daysRes.rows.map((r: any) => ({
    date: r.date,
    count: Number(r.count),
    status: r.status,
  }));

  const anomalies: AccessAnomaly[] = [
    ...offHoursRes.rows.map((r: any) => ({
      type: 'OFF_HOURS' as const,
      date: r.date,
      uid: r.uid ?? null,
      count: Number(r.count),
    })),
    ...heavyRes.rows.map((r: any) => ({
      type: 'HEAVY_ACCESS' as const,
      date: r.date,
      uid: r.uid ?? null,
      count: Number(r.count),
    })),
    ...downloadRes.rows.map((r: any) => ({
      type: 'DOWNLOAD' as const,
      date: r.date,
      uid: r.uid ?? null,
      count: Number(r.count),
    })),
  ];

  anomalies.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.type !== b.type) return a.type.localeCompare(b.type);
    return (a.uid || '').localeCompare(b.uid || '');
  });

  return { days, anomalies };
}
