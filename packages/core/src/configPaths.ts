/**
 * COBIL-ONE Unified System Configuration Paths
 * Canonical Firestore paths across customer and admin apps.
 */

export const CONFIG = {
  globalApis: 'system_config/global_apis',
  maintenance: 'system_config/maintenance',
  menus: 'system_config/menus',
  pricing: 'SystemConfig/Pricing',
  usagePricing: 'SystemConfig/UsagePricing',
  billingPolicy: 'SystemConfig/BillingPolicy',
  featureFlags: 'SystemSettings/FeatureFlags',
  killSwitches: 'System_Config/MasterAPIs',
  companySetting: (cc: string, name: string) => `Companies/${cc}/Settings/${name}`,
} as const;

export type ConfigKey = keyof typeof CONFIG;

export interface DocPathParts {
  collection: string;
  docId: string;
}

/**
 * Splits a slash-delimited Firestore document path into collection path and docId.
 * Example: 'SystemConfig/BillingPolicy' -> { collection: 'SystemConfig', docId: 'BillingPolicy' }
 * Example: 'Companies/c1/Settings/general' -> { collection: 'Companies/c1/Settings', docId: 'general' }
 */
export function splitDocPath(path: string): DocPathParts {
  if (!path || typeof path !== 'string') {
    throw new Error('Path must be a non-empty string');
  }
  const clean = path.replace(/^\/+|\/+$/g, '');
  const segments = clean.split('/').filter(Boolean);
  if (segments.length < 2) {
    throw new Error(`Invalid Firestore doc path: "${path}". Expected at least collection/docId.`);
  }
  const docId = segments[segments.length - 1];
  const collection = segments.slice(0, -1).join('/');
  return { collection, docId };
}

/**
 * Checks whether a given path refers to one of the canonical system config paths.
 */
export function isConfigDocPath(path: string): boolean {
  if (!path || typeof path !== 'string') return false;
  const clean = path.replace(/^\/+|\/+$/g, '');
  return (
    clean.startsWith('system_config/') ||
    clean.startsWith('SystemConfig/') ||
    clean.startsWith('SystemSettings/') ||
    clean.startsWith('System_Config/') ||
    clean.startsWith('Companies/')
  );
}
