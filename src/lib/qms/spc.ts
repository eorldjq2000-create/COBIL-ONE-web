import type { QmsItemSummary } from './qmsSpecTypes';

// 출처: ASTM/AIAG X̄-R 계수 (n = 2 ~ 10)
export const SPC_FACTORS: Record<number, { a2: number; d3: number; d4: number }> = {
  2: { a2: 1.88, d3: 0, d4: 3.267 }, 3: { a2: 1.023, d3: 0, d4: 2.574 },
  4: { a2: 0.729, d3: 0, d4: 2.282 }, 5: { a2: 0.577, d3: 0, d4: 2.114 },
  6: { a2: 0.483, d3: 0, d4: 2.004 }, 7: { a2: 0.419, d3: 0.076, d4: 1.924 },
  8: { a2: 0.373, d3: 0.136, d4: 1.864 }, 9: { a2: 0.337, d3: 0.184, d4: 1.816 },
  10: { a2: 0.308, d3: 0.223, d4: 1.777 },
};

export const D2_BY_N: Record<number, number> = {
  2: 1.128, 3: 1.693, 4: 2.059, 5: 2.326, 6: 2.534,
  7: 2.704, 8: 2.847, 9: 2.970, 10: 3.078,
};

export interface SpcInspectionInput {
  id?: string;
  inspected_at?: string | null;
  created_at?: string | null;
  item_summary?: QmsItemSummary[] | null;
  [key: string]: unknown;
}

export interface SpcPoint {
  id: string;
  at: string;
  xbar: number;
  r: number;
  n: number;
  outOfControl?: boolean;
  outOfSpec?: boolean;
}

export interface SpcLimits {
  repN: number;
  xbarbar: number;
  rbar: number;
  uclX: number;
  lclX: number;
  clX: number;
  uclR: number;
  lclR: number;
  clR: number;
}

export interface SpcSpecLines {
  lower: number | null;
  upper: number | null;
  unit?: string | null;
  name?: string | null;
}

export type SpcReason = 'TOO_FEW_POINTS' | 'SUBGROUP_UNSUPPORTED';

export type CapabilityReason = 'OK' | 'NO_LIMITS' | 'NO_SPEC' | 'ONE_SIDED' | 'UNSUPPORTED_N' | 'ZERO_SIGMA';

export interface CapabilityResult {
  cp: number | null;
  cpk: number | null;
  sigma: number | null;
  reason: CapabilityReason;
}

export interface SpcResult {
  points: SpcPoint[];
  limits: SpcLimits | null;
  spec: SpcSpecLines;
  reason: SpcReason | null;
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

export function calculateMode(numbers: number[]): number | null {
  if (numbers.length === 0) return null;
  const counts = new Map<number, number>();
  let maxCount = 0;
  let mode: number | null = null;
  for (const n of numbers) {
    const c = (counts.get(n) || 0) + 1;
    counts.set(n, c);
    if (c > maxCount) {
      maxCount = c;
      mode = n;
    }
  }
  return mode;
}

export function calculateSpc(
  inspections: SpcInspectionInput[],
  itemNo: number
): SpcResult {
  const points: SpcPoint[] = [];
  let latestItem: QmsItemSummary | null = null;
  let latestAt = '';

  for (const insp of inspections) {
    const at = insp.inspected_at || insp.created_at;
    if (!at || typeof at !== 'string') continue;
    const summaries = Array.isArray(insp.item_summary) ? insp.item_summary : [];
    const item = summaries.find((s) => s && s.item_no === itemNo);
    if (!item) continue;

    if (isFiniteNumber(item.mean) && isFiniteNumber(item.min) && isFiniteNumber(item.max) && isFiniteNumber(item.n) && item.n >= 1) {
      points.push({ id: insp.id || '', at, xbar: item.mean, r: item.max - item.min, n: item.n });
      if (!latestAt || at >= latestAt) {
        latestAt = at;
        latestItem = item;
      }
    }
  }

  points.sort((a, b) => a.at.localeCompare(b.at));

  const spec: SpcSpecLines = {
    lower: latestItem && isFiniteNumber(latestItem.lower) ? latestItem.lower : null,
    upper: latestItem && isFiniteNumber(latestItem.upper) ? latestItem.upper : null,
    unit: latestItem?.unit ?? null,
    name: latestItem?.name ?? null,
  };

  let limits: SpcLimits | null = null;
  let reason: SpcReason | null = null;

  if (points.length < 5) {
    reason = 'TOO_FEW_POINTS';
  } else {
    const repN = calculateMode(points.map((p) => p.n));
    if (repN === null || repN < 2 || repN > 10 || !SPC_FACTORS[repN]) {
      reason = 'SUBGROUP_UNSUPPORTED';
    } else {
      const k = points.length;
      const xbarbar = points.reduce((acc, p) => acc + p.xbar, 0) / k;
      const rbar = points.reduce((acc, p) => acc + p.r, 0) / k;
      const factor = SPC_FACTORS[repN];
      limits = {
        repN, xbarbar, rbar,
        uclX: xbarbar + factor.a2 * rbar,
        lclX: xbarbar - factor.a2 * rbar,
        clX: xbarbar,
        uclR: factor.d4 * rbar,
        lclR: factor.d3 * rbar,
        clR: rbar,
      };
    }
  }

  for (const p of points) {
    if (limits && (p.xbar > limits.uclX || p.xbar < limits.lclX || p.r > limits.uclR || p.r < limits.lclR)) {
      p.outOfControl = true;
    }
    if (spec.lower != null && p.xbar < spec.lower) p.outOfSpec = true;
    if (spec.upper != null && p.xbar > spec.upper) p.outOfSpec = true;
  }

  return { points, limits, spec, reason };
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

export function calculateCapability(
  limits: SpcLimits | null | undefined,
  spec: SpcSpecLines | null | undefined
): CapabilityResult {
  if (!limits) return { cp: null, cpk: null, sigma: null, reason: 'NO_LIMITS' };
  const d2 = D2_BY_N[limits.repN];
  if (!d2 || limits.repN < 2 || limits.repN > 10) return { cp: null, cpk: null, sigma: null, reason: 'UNSUPPORTED_N' };
  const rawSigma = limits.rbar / d2;
  if (!Number.isFinite(rawSigma) || rawSigma <= 0) {
    return { cp: null, cpk: null, sigma: Number.isFinite(rawSigma) ? round4(rawSigma) : null, reason: 'ZERO_SIGMA' };
  }
  const sigma = round4(rawSigma);
  const hasUpper = spec?.upper != null && Number.isFinite(spec.upper);
  const hasLower = spec?.lower != null && Number.isFinite(spec.lower);
  if (!hasUpper && !hasLower) return { cp: null, cpk: null, sigma, reason: 'NO_SPEC' };

  const xbar = limits.xbarbar;
  if (hasUpper && hasLower) {
    const cp = round4((spec!.upper! - spec!.lower!) / (6 * rawSigma));
    const cpu = (spec!.upper! - xbar) / (3 * rawSigma);
    const cpl = (xbar - spec!.lower!) / (3 * rawSigma);
    return { cp, cpk: round4(Math.min(cpu, cpl)), sigma, reason: 'OK' };
  }
  if (hasUpper) {
    return { cp: null, cpk: round4((spec!.upper! - xbar) / (3 * rawSigma)), sigma, reason: 'ONE_SIDED' };
  }
  return { cp: null, cpk: round4((xbar - spec!.lower!) / (3 * rawSigma)), sigma, reason: 'ONE_SIDED' };
}
