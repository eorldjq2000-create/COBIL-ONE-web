import { resolveProviderMode } from '../../integrations/providerMode';
import type { HometaxCollectProvider } from './hometaxProvider';
import { createHometaxMockProvider } from './hometaxMockProvider';
import { createHometaxPopbillProvider } from './hometaxPopbillProvider';
import { createHometaxPopbillTransport, type HometaxFetch } from './hometaxPopbillTransport';
import { decryptSecret, TaxCryptoError } from './taxCrypto';

export type HometaxProviderFactoryError =
  | 'PROVIDER_NOT_CONFIGURED'
  | 'PROVIDER_OFF'
  | 'POPBILL_KEY_NOT_CONFIGURED'
  | 'POPBILL_KEY_INVALID';

export interface BuildHometaxProviderDeps {
  db: {
    collection(name: string): {
      doc(id: string): {
        get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
      };
    };
  };
  env: Record<string, string | undefined>;
  fetch?: HometaxFetch;
  forceMock?: boolean;
}

export type BuildHometaxProviderResult =
  | { ok: true; mode: 'mock' | 'test' | 'live'; provider: HometaxCollectProvider }
  | { ok: false; code: HometaxProviderFactoryError };

export async function buildHometaxProvider(
  deps: BuildHometaxProviderDeps
): Promise<BuildHometaxProviderResult> {
  if (deps.forceMock) {
    return { ok: true, mode: 'mock', provider: createHometaxMockProvider() };
  }

  const rawEnv = deps.env.VERCEL_ENV;
  let deployEnv: 'production' | 'preview' | 'development';

  if (rawEnv === undefined || rawEnv === '') {
    deployEnv = 'development';
  } else if (rawEnv === 'production' || rawEnv === 'preview' || rawEnv === 'development') {
    deployEnv = rawEnv;
  } else {
    return { ok: false, code: 'PROVIDER_OFF' };
  }

  if (deployEnv !== 'production') {
    return { ok: true, mode: 'mock', provider: createHometaxMockProvider() };
  }

  const docSnap = await deps.db.collection('system_config').doc('global_apis').get();
  const data = docSnap && docSnap.exists ? docSnap.data() : undefined;
  if (!data) {
    return { ok: false, code: 'PROVIDER_NOT_CONFIGURED' };
  }

  const rawId = typeof data.popbill_id === 'string' ? data.popbill_id.trim() : '';
  const hasId = rawId.length > 0;
  const hasEncField = data.popbill_auth_key_enc !== undefined && data.popbill_auth_key_enc !== null;
  const hasKey = hasId && hasEncField;

  let popbillMode: 'test' | 'live' | null = null;
  if (data.popbill_mode === 'test' || data.popbill_mode === 'live') {
    popbillMode = data.popbill_mode;
  }

  const resolvedMode = resolveProviderMode({
    deployEnv: 'production',
    hasKey,
    mode: popbillMode,
  });

  if (resolvedMode === 'off' || resolvedMode === 'mock') {
    return { ok: false, code: 'PROVIDER_NOT_CONFIGURED' };
  }

  let secretKey: string;
  try {
    if (typeof data.popbill_auth_key_enc !== 'string' || data.popbill_auth_key_enc.trim().length === 0) {
      return { ok: false, code: 'PROVIDER_NOT_CONFIGURED' };
    }
    secretKey = decryptSecret(data.popbill_auth_key_enc.trim(), deps.env);
  } catch (err: unknown) {
    if (err instanceof TaxCryptoError && err.code === 'KEY_NOT_CONFIGURED') {
      return { ok: false, code: 'POPBILL_KEY_NOT_CONFIGURED' };
    }
    return { ok: false, code: 'POPBILL_KEY_INVALID' };
  }

  const fetchFn = deps.fetch || (globalThis.fetch as HometaxFetch);
  const transport = createHometaxPopbillTransport({
    fetch: fetchFn,
    env: resolvedMode,
    linkId: rawId,
    secretKey,
  });

  return {
    ok: true,
    mode: resolvedMode,
    provider: createHometaxPopbillProvider(transport),
  };
}
