import type { BankCollectProvider } from './types';
import { createMockBankProvider } from './mockBankProvider';
import { PopbillBankProvider } from './popbillBankProvider';
import { CodefBankProvider } from './codefBankProvider';
import { getCodefConfig } from '@/lib/codef/codefConfig';
import { decryptSecret, TaxCryptoError } from '@/lib/finance/taxInvoice/taxCrypto';

export type BankProviderError = 'PROVIDER_NOT_CONFIGURED' | 'PROVIDER_OFF' | 'INVALID_CONFIG';

export interface BuildBankProviderDeps {
  db?: any;
  env?: Record<string, string | undefined>;
  forceMock?: boolean;
  providerType?: 'POPBILL' | 'CODEF' | 'MOCK';
  connectedId?: string;
  fetch?: typeof fetch;
}

export type BuildBankProviderResult =
  | { ok: true; provider: BankCollectProvider }
  | { ok: false; code: BankProviderError; message?: string };

export async function buildBankProvider(deps: BuildBankProviderDeps = {}): Promise<BuildBankProviderResult> {
  const env = deps.env || process.env;
  const rawEnv = env.VERCEL_ENV;
  const isProd = rawEnv === 'production';

  if (deps.forceMock || !isProd || deps.providerType === 'MOCK') {
    return { ok: true, provider: createMockBankProvider() };
  }

  const requestedType = deps.providerType || 'POPBILL';

  if (requestedType === 'CODEF') {
    const config = await getCodefConfig(deps.db);
    if (!config.enabled || !config.clientId || !config.clientSecret) {
      return { ok: false, code: 'PROVIDER_NOT_CONFIGURED', message: 'CODEF 설정이 구성되지 않았습니다.' };
    }
    return { ok: true, provider: new CodefBankProvider(config, deps.connectedId) };
  }

  // Default: POPBILL
  let db = deps.db;
  if (!db) {
    const { getAdminDb } = await import('@/lib/firebase-admin');
    db = getAdminDb();
  }

  const docSnap = await db.collection('system_config').doc('global_apis').get();
  const data = docSnap?.exists ? docSnap.data() : null;
  if (!data) {
    return { ok: false, code: 'PROVIDER_NOT_CONFIGURED', message: '팝빌 전역 API 설정이 없습니다.' };
  }

  const linkId = typeof data.popbill_id === 'string' ? data.popbill_id.trim() : '';
  const authKeyEnc = typeof data.popbill_auth_key_enc === 'string' ? data.popbill_auth_key_enc.trim() : '';

  if (!linkId || !authKeyEnc) {
    return { ok: false, code: 'PROVIDER_NOT_CONFIGURED', message: '팝빌 계좌조회 키가 구성되지 않았습니다.' };
  }

  let secretKey: string;
  try {
    secretKey = decryptSecret(authKeyEnc, env as any);
  } catch (err: unknown) {
    if (err instanceof TaxCryptoError) {
      return { ok: false, code: 'PROVIDER_NOT_CONFIGURED', message: '팝빌 키 복호화에 실패했습니다.' };
    }
    return { ok: false, code: 'INVALID_CONFIG', message: '팝빌 설정 오류' };
  }

  const popbillMode = data.popbill_mode === 'live' ? 'live' : 'test';
  const provider = new PopbillBankProvider({
    linkId,
    secretKey,
    env: popbillMode,
    fetch: deps.fetch,
  });

  return { ok: true, provider };
}
