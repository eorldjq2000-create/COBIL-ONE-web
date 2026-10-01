import type { ModuleId } from './moduleCatalog';

export type FeatureKey = 'purchase' | 'salesDocs' | 'trade' | 'qualityClaims';

export const FEATURE_ACCESS: Record<FeatureKey, readonly ModuleId[]> = {
  purchase: ['sales', 'scm'],
  salesDocs: ['sales', 'scm'],
  trade: ['sales', 'scm'],
  qualityClaims: ['qms', 'scm'],
};

export const MENU_ITEM_FEATURE: Record<string, FeatureKey> = {
  'scm.purchase-orders': 'purchase',
  'scm.inbound': 'purchase',
  'scm.returns': 'purchase',
  'scm.quotations': 'salesDocs',
  'scm.sales-orders': 'salesDocs',
  'scm.shipments': 'salesDocs',
  'scm.estimates': 'salesDocs',
  'scm.trade': 'trade',
  'scm.quality-claims': 'qualityClaims',
};

export function modulesForFeature(f: FeatureKey): readonly ModuleId[] {
  return FEATURE_ACCESS[f] || [];
}
