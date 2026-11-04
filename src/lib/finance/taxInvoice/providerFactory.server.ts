// 서버 전용 — 화면 import 금지
import { resolveProviderMode } from '../../integrations/providerMode';
import { type TaxInvoiceProvider } from './provider';
import { createMockProvider } from './mockProvider';
import { decryptSecret, TaxCryptoError } from './taxCrypto';

export type ProviderFactoryError =
  | 'PROVIDER_OFF'
  | 'POPBILL_NOT_CONFIGURED'
  | 'POPBILL_KEY_NOT_CONFIGURED'
  | 'POPBILL_KEY_INVALID';

export interface BuildTaxProviderDeps {
  db: {
    collection(name: string): {
      doc(id: string): {
        get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
      };
    };
  };
  env: Record<string, string | undefined>;
  createPopbill: (args: { env: 'test' | 'live'; linkId: string; secretKey: string }) => TaxInvoiceProvider;
  companyCode?: string;
  company_code?: string;
}

export type BuildTaxProviderResult =
  | { ok: true; mode: 'mock' | 'test' | 'live'; provider: TaxInvoiceProvider }
  | { ok: false; code: ProviderFactoryError };

export async function buildTaxProvider(deps: BuildTaxProviderDeps): Promise<BuildTaxProviderResult> {
  if (deps.companyCode?.startsWith('DEMO-') || deps.company_code?.startsWith('DEMO-')) {
    return { ok: true, mode: 'mock', provider: createMockProvider() };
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
    return { ok: true, mode: 'mock', provider: createMockProvider() };
  }

  const docSnap = await deps.db.collection('system_config').doc('global_apis').get();
  const data = docSnap && docSnap.exists ? docSnap.data() : undefined;
  if (!data) {
    return { ok: false, code: 'PROVIDER_OFF' };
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
    if (data.popbill_mode === 'live' && !hasKey) {
      return { ok: false, code: 'POPBILL_NOT_CONFIGURED' };
    }
    return { ok: false, code: 'PROVIDER_OFF' };
  }

  let secretKey: string;
  try {
    if (typeof data.popbill_auth_key_enc !== 'string' || data.popbill_auth_key_enc.trim().length === 0) {
      return { ok: false, code: 'POPBILL_KEY_INVALID' };
    }
    secretKey = decryptSecret(data.popbill_auth_key_enc.trim(), deps.env);
  } catch (err: unknown) {
    if (err instanceof TaxCryptoError && err.code === 'KEY_NOT_CONFIGURED') {
      return { ok: false, code: 'POPBILL_KEY_NOT_CONFIGURED' };
    }
    return { ok: false, code: 'POPBILL_KEY_INVALID' };
  }

  const provider = deps.createPopbill({
    env: resolvedMode,
    linkId: rawId,
    secretKey,
  });

  return {
    ok: true,
    mode: resolvedMode,
    provider,
  };
}
