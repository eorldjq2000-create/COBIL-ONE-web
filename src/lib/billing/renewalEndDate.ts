import { kstEndOfDayAfter, KST_OFFSET_MS } from '@/lib/kst';
import { isAddonModule, ADDON_IDS } from '../subscription/moduleCatalog';

export function computeRenewalEndDate(
  currentEnd: Date | null,
  now: Date,
  months = 1
): Date {
  const base = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  const res = kstEndOfDayAfter(base, { months });

  const baseKst = new Date(base.getTime() + KST_OFFSET_MS);
  const targetMonth = (baseKst.getUTCMonth() + months) % 12;
  const resKst = new Date(res.getTime() + KST_OFFSET_MS);

  if (resKst.getUTCMonth() !== targetMonth) {
    resKst.setUTCDate(0);
    resKst.setUTCHours(23, 59, 59, 999);
    return new Date(resKst.getTime() - KST_OFFSET_MS);
  }

  return res;
}

export function isSameModuleConfig(
  companyData: Record<string, unknown> | null | undefined,
  selectedModules: Record<string, unknown> | null | undefined,
  extraSeats?: Record<string, unknown> | null | undefined
): boolean {
  if (!companyData || companyData.subscriptionStatus !== 'ACTIVE') return false;

  const activeMods = (companyData.activeModules || {}) as Record<string, { status?: string; qty?: number }>;
  const currentActiveIds = Object.keys(activeMods)
    .filter((m) => activeMods[m]?.status === 'ACTIVE')
    .sort();

  const selectedIds = Object.keys(selectedModules || {})
    .filter((m) => Boolean(selectedModules?.[m]))
    .sort();

  if (currentActiveIds.length === 0 || currentActiveIds.length !== selectedIds.length) {
    return false;
  }

  for (let i = 0; i < currentActiveIds.length; i++) {
    if (currentActiveIds[i] !== selectedIds[i]) return false;
  }

  const curSeats = (companyData.moduleSeats || {}) as Record<string, { extra?: number }>;
  const newSeats = (extraSeats || {}) as Record<string, number>;
  for (const m of currentActiveIds) {
    const curExtra = Number(curSeats[m]?.extra || 0);
    const newExtra = Number(newSeats[m] || 0);
    if (curExtra !== newExtra) return false;
  }

  // ADDON-1: 연동 부가 옵션 수량(qty) 일치 여부 검증
  for (const m of currentActiveIds) {
    if (isAddonModule(m)) {
      const curQty = Number(activeMods[m]?.qty || 1);
      const sel = selectedModules?.[m];
      const newQty = typeof sel === 'number'
        ? sel
        : typeof sel === 'object' && sel !== null && 'qty' in sel
          ? Number((sel as { qty?: unknown }).qty)
          : 1;
      if (curQty !== newQty) return false;
    }
  }

  return true;
}
