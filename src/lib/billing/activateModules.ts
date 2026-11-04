import { isAddonModule } from '../subscription/moduleCatalog';

export type ActiveModuleEntry = {
  status: 'ACTIVE';
  activated_at: string;
  qty?: number;
};

export type ActiveModulesMap = Record<string, ActiveModuleEntry>;

export function buildActiveModules(
  selectedModules: Record<string, unknown> | undefined,
  nowIso: string,
  addonQuantities?: Record<string, number>
): ActiveModulesMap {
  const activeModules: ActiveModulesMap = {};
  if (!selectedModules) {
    return activeModules;
  }

  for (const [modId, isSelected] of Object.entries(selectedModules)) {
    if (isSelected) {
      let qty: number | undefined;

      if (addonQuantities && typeof addonQuantities[modId] === 'number') {
        qty = Math.max(1, Math.floor(addonQuantities[modId]));
      } else if (typeof isSelected === 'number' && Number.isFinite(isSelected) && isSelected > 0) {
        qty = Math.max(1, Math.floor(isSelected));
      } else if (typeof isSelected === 'object' && isSelected !== null && 'qty' in isSelected) {
        const rawQty = Number((isSelected as { qty?: unknown }).qty);
        if (Number.isFinite(rawQty) && rawQty > 0) {
          qty = Math.max(1, Math.floor(rawQty));
        }
      }

      if (qty === undefined && isAddonModule(modId)) {
        qty = 1;
      }

      activeModules[modId] = {
        status: 'ACTIVE',
        activated_at: nowIso,
        ...(qty !== undefined ? { qty } : {}),
      };
    }
  }

  return activeModules;
}
