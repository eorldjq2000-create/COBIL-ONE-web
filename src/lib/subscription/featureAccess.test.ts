import { describe, it, expect } from 'vitest';
import {
  FEATURE_ACCESS,
  MENU_ITEM_FEATURE,
  modulesForFeature,
  type FeatureKey,
} from './featureAccess';

describe('featureAccess', () => {
  it('returns expected module lists for each feature key', () => {
    expect(modulesForFeature('purchase')).toEqual(['sales', 'scm']);
    expect(modulesForFeature('salesDocs')).toEqual(['sales', 'scm']);
    expect(modulesForFeature('trade')).toEqual(['sales', 'scm']);
    expect(modulesForFeature('qualityClaims')).toEqual(['qms', 'scm']);
    expect(modulesForFeature('qualityControl')).toEqual(['qms']);
  });

  it('ensures all values in MENU_ITEM_FEATURE are valid FEATURE_ACCESS keys', () => {
    const validKeys = Object.keys(FEATURE_ACCESS) as FeatureKey[];
    for (const [menuKey, featureKey] of Object.entries(MENU_ITEM_FEATURE)) {
      expect(validKeys).toContain(featureKey);
    }
  });

  it('maps expected scm items to features', () => {
    expect(MENU_ITEM_FEATURE['scm.purchase-orders']).toBe('purchase');
    expect(MENU_ITEM_FEATURE['scm.inbound']).toBe('purchase');
    expect(MENU_ITEM_FEATURE['scm.returns']).toBe('purchase');
    expect(MENU_ITEM_FEATURE['scm.quotations']).toBe('salesDocs');
    expect(MENU_ITEM_FEATURE['scm.sales-orders']).toBe('salesDocs');
    expect(MENU_ITEM_FEATURE['scm.shipments']).toBe('salesDocs');
    expect(MENU_ITEM_FEATURE['scm.estimates']).toBe('purchase');
    expect(MENU_ITEM_FEATURE['scm.trade']).toBe('trade');
    expect(MENU_ITEM_FEATURE['scm.quality-claims']).toBe('qualityClaims');
    expect(MENU_ITEM_FEATURE['production.qc']).toBe('qualityControl');
  });
});
