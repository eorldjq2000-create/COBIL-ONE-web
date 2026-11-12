import { MODULE_IDS, type BaseModuleId } from './moduleCatalog';
import { MODULE_LINKS, type LinkId } from './moduleLinks';

export interface RightsView {
  subscription?: { id?: unknown; status?: unknown; planVersionId?: unknown; startsOn?: unknown; endsOn?: unknown } | null;
  modules?: Record<string, unknown> | null;
}

export function ownedModuleIds(modules: Record<string, unknown> | null | undefined): BaseModuleId[] {
  if (!modules) return [];
  return MODULE_IDS.filter((id) => {
    const v = modules[id];
    const status = typeof v === 'string' ? v : (v && typeof v === 'object' ? (v as { status?: unknown }).status : undefined);
    return status === 'ACTIVE' || status === 'TRIAL';
  });
}

export function selectedModuleIds(selected: Record<string, unknown>): BaseModuleId[] {
  return MODULE_IDS.filter((id) => id === 'core' || Boolean(selected[id]));
}

export function newlyEnabledLinks(before: readonly string[], after: readonly string[]): LinkId[] {
  return MODULE_LINKS.filter(
    (l) => l.requires.every((r) => after.includes(r)) && !l.requires.every((r) => before.includes(r)),
  ).map((l) => l.id);
}

export function previewLinks(owned: readonly string[], selected: readonly string[]) {
  const union = Array.from(new Set([...owned, ...selected]));
  const willEnableIds = newlyEnabledLinks(owned, union);
  const willEnable = MODULE_LINKS.filter((l) => willEnableIds.includes(l.id));

  const oneMore: { id: LinkId; labelKey: string; missing: BaseModuleId }[] = [];
  for (const l of MODULE_LINKS) {
    const missing = l.requires.filter((r) => !union.includes(r));
    if (missing.length === 1) {
      oneMore.push({ id: l.id, labelKey: l.labelKey, missing: missing[0] });
    }
  }

  return { willEnable, oneMore };
}

export function nextMonthEnd(startsOn: string): string {
  const [y, m, d] = startsOn.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const t = new Date(Date.UTC(ny, nm - 1, Math.min(d, last)) - 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

export const PURCHASE_RESULT_KEY = 'cobil_module_purchase_result';
