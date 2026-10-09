// 서버 전용 — 화면 import 금지
import { decryptCarrierKeyStrict } from '../parcel/carrierSecret';
import type { CarrierContractPublic, ProviderCredentialContext } from './issuer';
import { providerMode, type GlobalKeys, type ProviderMode } from './providerMode';

export interface BuildProviderContextOptions {
  env?: {
    VERCEL_ENV?: 'production' | 'preview' | 'development';
    CARRIER_ENCRYPTION_SECRET?: string;
    [key: string]: unknown;
  };
  nowMs?: number;
}

export interface BuildProviderContextResult {
  mode: ProviderMode;
  ctx: ProviderCredentialContext | null;
}

/**
 * 업체 호출에 넘길 서버 전용 컨텍스트 빌드
 * - system_config/global_apis 읽기
 * - providerMode 판정 (off 면 ctx null)
 * - CarrierContractPublic (secret 없음) + serviceKey + companySecret (strict 복호화) + timeoutMs:10000
 */
export async function buildProviderContext(
  db: { collection: (name: string) => any },
  cc: string,
  contractDoc: Record<string, any>,
  options?: BuildProviderContextOptions
): Promise<BuildProviderContextResult> {
  const globalApisSnap = await db.collection('system_config').doc('global_apis').get();
  const globalApis = globalApisSnap && globalApisSnap.exists ? globalApisSnap.data() : null;

  const keys: GlobalKeys = {
    goodsflow_api_key: globalApis?.goodsflow_api_key,
    epost_service_key: globalApis?.epost_service_key,
  };
  const parcel_mode = globalApis?.parcel_mode ?? null;

  const deployEnv = (options?.env?.VERCEL_ENV || process.env.VERCEL_ENV || 'development') as
    | 'production'
    | 'preview'
    | 'development';

  const mode = providerMode({ deployEnv, keys, parcel_mode });
  if (mode === 'off') {
    return { mode: 'off', ctx: null };
  }

  const contract: CarrierContractPublic = {
    carrier_code: contractDoc.carrier_code,
    issuer: contractDoc.issuer,
    biz_reg_no: contractDoc.biz_reg_no,
    contract_code: contractDoc.contract_code,
    customer_no: contractDoc.customer_no,
    sender: contractDoc.sender,
    default_fare_type: contractDoc.default_fare_type || 'CREDIT',
  };

  let serviceKey = '';
  if (contractDoc.issuer === 'epost') {
    serviceKey = keys.epost_service_key || '';
  } else if (contractDoc.issuer === 'goodsflow') {
    serviceKey = keys.goodsflow_api_key || '';
  }

  let companySecret: string | undefined;
  if (contractDoc.secret_enc) {
    const masterSecret =
      (options?.env?.CARRIER_ENCRYPTION_SECRET as string) ||
      process.env.CARRIER_ENCRYPTION_SECRET ||
      '';
    if (!masterSecret) {
      throw new Error('CARRIER_ENCRYPTION_SECRET is not configured');
    }
    companySecret = decryptCarrierKeyStrict(contractDoc.secret_enc, masterSecret);
  }

  return {
    mode,
    ctx: {
      contract,
      companySecret,
      serviceKey,
      mode,
      timeoutMs: 10000,
    },
  };
}
