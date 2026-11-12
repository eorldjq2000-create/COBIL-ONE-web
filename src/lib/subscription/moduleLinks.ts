import type { BaseModuleId } from './moduleCatalog';

export const SALES_MODULE_W4: Readonly<Record<BaseModuleId, readonly string[]>> = {
  core: ['I', 'G', 'D'],
  scm: ['L', 'T'],
  production: ['N'],
  sales: ['S', 'P', 'U'],
  finance: ['F'],
  hr: ['H'],
  approval: ['A'],
  qms: ['Q'],
};

export const ALWAYS_ON_W4 = ['C', 'B', 'Z', 'X', 'AD'] as const;

export type LinkId = 'L1' | 'L2' | 'L3' | 'L4';

export const MODULE_LINKS: readonly { id: LinkId; requires: readonly BaseModuleId[]; labelKey: string }[] = [
  { id: 'L1', requires: ['sales', 'scm'], labelKey: '주문→출하 자동 연결' },
  { id: 'L2', requires: ['scm', 'finance'], labelKey: '출하→매출 전표 자동 연결' },
  { id: 'L3', requires: ['approval', 'sales'], labelKey: '결재→발주 자동 연결' },
  { id: 'L4', requires: ['production', 'sales'], labelKey: '자재 부족→구매요청 연결' },
] as const;

export function linkW4Modules(id: LinkId): string[] {
  const link = MODULE_LINKS.find(l => l.id === id);
  if (!link) {
    throw new Error(`Unknown link id: ${id}`);
  }
  const w4Set = new Set<string>();
  for (const mod of link.requires) {
    const w4List = SALES_MODULE_W4[mod];
    if (w4List) {
      for (const w4 of w4List) {
        w4Set.add(w4);
      }
    }
  }
  return [...w4Set].sort();
}
