import {
  getIntegrationStatus,
  type ExternalIntegrationId,
  type LocalIntegrationsConfig,
} from './externalIntegrations';

/**
 * Returns true when running in standalone local install mode
 * (`NEXT_PUBLIC_COBIL_LOCAL_MODE=true` or `COBIL_LOCAL_MODE=true`).
 */
export function isLocalInstallMode(): boolean {
  const publicFlag =
    typeof process !== 'undefined' && process.env
      ? process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE
      : undefined;
  if (publicFlag === 'true') return true;

  const serverFlag =
    typeof process !== 'undefined' && process.env
      ? process.env.COBIL_LOCAL_MODE
      : undefined;
  return serverFlag === 'true';
}

/**
 * In local install mode, external paid integrations remain locked by default
 * until unlocked via update + BYOK key (`status === 'READY'`).
 * In SaaS mode, returns true so normal SaaS integration behavior is preserved.
 */
export function isIntegrationEnabled(
  id: ExternalIntegrationId,
  config?: LocalIntegrationsConfig
): boolean {
  if (!isLocalInstallMode()) return true;
  return getIntegrationStatus(id, config).status === 'READY';
}
