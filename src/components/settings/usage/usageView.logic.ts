import { isMonthId, shiftMonthId, inWindow } from '@/lib/usage/usageMonthWindow';

export interface UsageRowT {
  count: number;
  refunded: number;
  net: number;
  coins: number;
  included: number | null;
  coins_per_extra: number | null;
  charging: boolean;
}

export interface TrackingRowT {
  count: number;
  included: number | null;
  coins_per_extra: number | null;
  charging: boolean;
  paid_lookups: number;
  paid_coins: number;
}

export interface UsageMonthlyResponse {
  view: 'full' | 'tracking';
  current_month: string;
  month: string;
  features: {
    waybill_issue?: UsageRowT;
    tax_invoice?: UsageRowT;
    parcel_tracking: TrackingRowT;
  };
}

function isNaturalInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function isNullableNaturalInt(v: unknown): v is number | null {
  return v === null || isNaturalInt(v);
}

function isValidUsageRow(r: unknown): r is UsageRowT {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  const o = r as Record<string, unknown>;
  return (
    isNaturalInt(o.count) &&
    isNaturalInt(o.refunded) &&
    isNaturalInt(o.net) &&
    isNaturalInt(o.coins) &&
    isNullableNaturalInt(o.included) &&
    isNullableNaturalInt(o.coins_per_extra) &&
    typeof o.charging === 'boolean'
  );
}

function isValidTrackingRow(r: unknown): r is TrackingRowT {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  const o = r as Record<string, unknown>;
  return (
    isNaturalInt(o.count) &&
    isNullableNaturalInt(o.included) &&
    isNullableNaturalInt(o.coins_per_extra) &&
    typeof o.charging === 'boolean' &&
    isNaturalInt(o.paid_lookups) &&
    isNaturalInt(o.paid_coins)
  );
}

export function parseUsageResponse(body: unknown): UsageMonthlyResponse | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;

  if (b.view !== 'full' && b.view !== 'tracking') return null;
  if (!isMonthId(b.current_month) || !isMonthId(b.month)) return null;
  if (!b.features || typeof b.features !== 'object' || Array.isArray(b.features)) return null;

  const f = b.features as Record<string, unknown>;
  if (!isValidTrackingRow(f.parcel_tracking)) return null;

  if (b.view === 'tracking') {
    if (f.waybill_issue !== undefined || f.tax_invoice !== undefined) return null;
  } else {
    if (f.waybill_issue !== undefined && !isValidUsageRow(f.waybill_issue)) return null;
    if (f.tax_invoice !== undefined && !isValidUsageRow(f.tax_invoice)) return null;
  }

  return body as UsageMonthlyResponse;
}

export function monthLabel(month: string, t: (key: string) => string): string {
  const y = month.slice(0, 4);
  const m = String(Number(month.slice(4, 6)));
  return t('{y}년 {m}월').replace('{y}', y).replace('{m}', m);
}

export function monthNav(
  month: string,
  current: string
): { prev: string | null; next: string | null } {
  try {
    const prevC = shiftMonthId(month, -1);
    const nextC = shiftMonthId(month, 1);
    return {
      prev: inWindow(prevC, current) ? prevC : null,
      next: inWindow(nextC, current) ? nextC : null,
    };
  } catch {
    return { prev: null, next: null };
  }
}

export type UsageLineKey = 'waybill_issue' | 'parcel_tracking' | 'tax_invoice';

export interface UsageLine {
  key: UsageLineKey;
  title: string;
  main: string;
  sub: string | null;
  note: string | null;
}

export function usageLines(
  data: UsageMonthlyResponse,
  t: (key: string) => string
): UsageLine[] {
  const fmt = (n: number) => new Intl.NumberFormat('en-US').format(n);
  const lines: UsageLine[] = [];

  if (data.features.waybill_issue) {
    const r = data.features.waybill_issue;
    const isReady = r.included === null;
    lines.push({
      key: 'waybill_issue',
      title: t('택배 송장 발행'),
      main: isReady
        ? t('{n}건').replace('{n}', fmt(r.net))
        : t('{n}건 / 포함 {m}건').replace('{n}', fmt(r.net)).replace('{m}', fmt(r.included as number)),
      sub: !isReady && r.coins > 0 ? t('초과 차감 {c}코인').replace('{c}', fmt(r.coins)) : null,
      note: isReady ? t('(요금 기준 준비 중 — 지금은 집계만)') : null,
    });
  }

  const tr = data.features.parcel_tracking;
  const isTrReady = tr.included === null;
  lines.push({
    key: 'parcel_tracking',
    title: t('배송 조회 송장'),
    main: isTrReady
      ? t('{n}건').replace('{n}', fmt(tr.count))
      : t('{n}건 / 상한 {m}건').replace('{n}', fmt(tr.count)).replace('{m}', fmt(tr.included as number)),
    sub: t('유료 조회 {n}회').replace('{n}', fmt(tr.paid_lookups)),
    note: isTrReady ? t('(요금 기준 준비 중 — 지금은 집계만)') : null,
  });

  if (data.features.tax_invoice) {
    const tx = data.features.tax_invoice;
    const isTxReady = tx.included === null;
    lines.push({
      key: 'tax_invoice',
      title: t('전자세금계산서'),
      main: isTxReady
        ? t('{n}건').replace('{n}', fmt(tx.net))
        : t('{n}건 / 포함 {m}건').replace('{n}', fmt(tx.net)).replace('{m}', fmt(tx.included as number)),
      sub: !isTxReady && tx.coins > 0 ? t('초과 차감 {c}코인').replace('{c}', fmt(tx.coins)) : null,
      note: isTxReady ? t('(요금 기준 준비 중 — 지금은 집계만)') : null,
    });
  }

  return lines;
}

export function isEmptyUsage(data: UsageMonthlyResponse): boolean {
  if (data.features.parcel_tracking.count !== 0 || data.features.parcel_tracking.paid_lookups !== 0) {
    return false;
  }
  if (data.features.waybill_issue && data.features.waybill_issue.count !== 0) {
    return false;
  }
  if (data.features.tax_invoice && data.features.tax_invoice.count !== 0) {
    return false;
  }
  return true;
}
