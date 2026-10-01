export type ActiveModuleEntry = {
  status: 'ACTIVE';
  activated_at: string;
};

export type ActiveModulesMap = Record<string, ActiveModuleEntry>;

export function buildActiveModules(
  selectedModules: Record<string, unknown> | undefined,
  nowIso: string
): ActiveModulesMap {
  const activeModules: ActiveModulesMap = {};
  if (!selectedModules) {
    return activeModules;
  }

  for (const [modId, isSelected] of Object.entries(selectedModules)) {
    if (isSelected) {
      activeModules[modId] = {
        status: 'ACTIVE',
        activated_at: nowIso,
      };
    }
  }

  return activeModules;
}
