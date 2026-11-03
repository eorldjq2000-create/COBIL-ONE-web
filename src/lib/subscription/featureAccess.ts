import type { ModuleId } from './moduleCatalog';

export type FeatureKey = 'purchase' | 'salesDocs' | 'trade' | 'qualityClaims' | 'qualityControl';

export const FEATURE_ACCESS: Record<FeatureKey, readonly ModuleId[]> = {
  purchase: ['sales', 'scm'],
  salesDocs: ['sales', 'scm'],
  trade: ['sales', 'scm'],
  qualityClaims: ['qms', 'scm'],
  qualityControl: ['qms'],
};

export const MENU_ITEM_FEATURE: Record<string, FeatureKey> = {
  'scm.purchase-orders': 'purchase',
  'scm.inbound': 'purchase',
  'scm.returns': 'purchase',
  'scm.quotations': 'salesDocs',
  'scm.sales-orders': 'salesDocs',
  'scm.shipments': 'salesDocs',
  'scm.estimates': 'purchase',
  'scm.trade': 'trade',
  'scm.trade-docs': 'trade',
  'scm.trade-lc': 'trade',
  'scm.quality-claims': 'qualityClaims',
  'production.qc': 'qualityControl',
};

export function modulesForFeature(f: FeatureKey): readonly ModuleId[] {
  return FEATURE_ACCESS[f] || [];
}
