import { describe, it, expect } from 'vitest';
import { CONFIG, splitDocPath, isConfigDocPath } from './configPaths';

describe('configPaths', () => {
  it('exposes canonical config paths according to SPEC §3', () => {
    expect(CONFIG.globalApis).toBe('system_config/global_apis');
    expect(CONFIG.maintenance).toBe('system_config/maintenance');
    expect(CONFIG.menus).toBe('system_config/menus');
    expect(CONFIG.pricing).toBe('SystemConfig/Pricing');
    expect(CONFIG.usagePricing).toBe('SystemConfig/UsagePricing');
    expect(CONFIG.billingPolicy).toBe('SystemConfig/BillingPolicy');
    expect(CONFIG.featureFlags).toBe('SystemSettings/FeatureFlags');
    expect(CONFIG.killSwitches).toBe('System_Config/MasterAPIs');
    expect(CONFIG.companySetting('c1', 'taxes')).toBe('Companies/c1/Settings/taxes');
  });

  it('splits simple 2-segment doc paths', () => {
    expect(splitDocPath(CONFIG.billingPolicy)).toEqual({
      collection: 'SystemConfig',
      docId: 'BillingPolicy',
    });
    expect(splitDocPath(CONFIG.globalApis)).toEqual({
      collection: 'system_config',
      docId: 'global_apis',
    });
    expect(splitDocPath(CONFIG.killSwitches)).toEqual({
      collection: 'System_Config',
      docId: 'MasterAPIs',
    });
  });

  it('splits multi-segment subcollection doc paths', () => {
    expect(splitDocPath(CONFIG.companySetting('CO123', 'Notification'))).toEqual({
      collection: 'Companies/CO123/Settings',
      docId: 'Notification',
    });
    expect(splitDocPath('/Companies/CO999/Settings/Billing/')).toEqual({
      collection: 'Companies/CO999/Settings',
      docId: 'Billing',
    });
  });

  it('throws on invalid or single-segment paths', () => {
    expect(() => splitDocPath('')).toThrow();
    expect(() => splitDocPath('SystemConfig')).toThrow();
    expect(() => splitDocPath('/onlyCollection/')).toThrow();
  });

  it('identifies canonical config doc paths', () => {
    expect(isConfigDocPath(CONFIG.billingPolicy)).toBe(true);
    expect(isConfigDocPath(CONFIG.globalApis)).toBe(true);
    expect(isConfigDocPath(CONFIG.featureFlags)).toBe(true);
    expect(isConfigDocPath(CONFIG.killSwitches)).toBe(true);
    expect(isConfigDocPath('Companies/CO1/Settings/general')).toBe(true);
    expect(isConfigDocPath('Users/u1')).toBe(false);
    expect(isConfigDocPath('Orders/ord123')).toBe(false);
  });
});
