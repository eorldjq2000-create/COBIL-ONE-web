export type CodefEnv = 'sandbox' | 'demo' | 'production';

export interface CodefConfig {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  publicKey: string;
  env: CodefEnv;
  dailySyncLimit: number;
  reason?: string;
}

let cachedConfig: CodefConfig | null = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

export function extractCodefConfig(data: any): CodefConfig {
  if (!data || typeof data !== 'object') {
    return { enabled: false, clientId: '', clientSecret: '', publicKey: '', env: 'sandbox', dailySyncLimit: 10, reason: 'MISSING_DATA' };
  }

  const rawEnv = data.codef_env !== undefined && data.codef_env !== null && String(data.codef_env).trim() !== ''
    ? String(data.codef_env).trim()
    : (process.env.CODEF_ENV ? String(process.env.CODEF_ENV).trim() : 'sandbox');

  if (rawEnv !== 'sandbox' && rawEnv !== 'demo' && rawEnv !== 'production') {
    throw new Error(`Invalid CODEF environment '${rawEnv}'. Allowed values: 'sandbox', 'demo', 'production'.`);
  }
  const env: CodefEnv = rawEnv;

  const clientId = typeof data.codef_card_client_id === 'string' ? data.codef_card_client_id.trim() : '';
  const clientSecret = typeof data.codef_card_client_secret === 'string' ? data.codef_card_client_secret.trim() : '';

  if (!clientId || !clientSecret) {
    return { enabled: false, clientId, clientSecret, publicKey: '', env, dailySyncLimit: 10, reason: 'MISSING_CREDENTIALS' };
  }

  let publicKey = typeof data.codef_public_key === 'string' ? data.codef_public_key.trim() : '';
  if (!publicKey && process.env.CODEF_PUBLIC_KEY) {
    publicKey = process.env.CODEF_PUBLIC_KEY.trim();
  }

  if (!publicKey) {
    return { enabled: false, clientId, clientSecret, publicKey: '', env, dailySyncLimit: 10, reason: 'MISSING_PUBLIC_KEY' };
  }

  const rawLimit = Number(data.codef_card_daily_sync_limit);
  const dailySyncLimit = !isNaN(rawLimit) && rawLimit > 0 ? rawLimit : 10;

  return { enabled: true, clientId, clientSecret, publicKey, env, dailySyncLimit };
}

export async function getCodefConfig(adminDbInstance?: any, options?: { bypassCache?: boolean }): Promise<CodefConfig> {
  const now = Date.now();
  if (!options?.bypassCache && cachedConfig && now - lastFetchTime < CACHE_TTL_MS) {
    return cachedConfig;
  }

  let db = adminDbInstance;
  if (!db) {
    const { adminDb } = await import('@/lib/firebaseAdmin');
    db = adminDb;
  }
  if (!db) {
    return { enabled: false, clientId: '', clientSecret: '', publicKey: '', env: 'sandbox', dailySyncLimit: 10, reason: 'DATABASE_UNAVAILABLE' };
  }

  const snap = await db.collection('system_config').doc('global_apis').get();
  const data = snap && snap.exists ? (typeof snap.data === 'function' ? snap.data() : snap.data) : null;
  const config = extractCodefConfig(data);
  cachedConfig = config;
  lastFetchTime = now;
  return config;
}

export function resetCodefConfigCache(): void {
  cachedConfig = null;
  lastFetchTime = 0;
}

export async function isKillSwitchActive(adminDbInstance?: any): Promise<boolean> {
  let db = adminDbInstance;
  if (db === undefined) {
    try {
      const { adminDb } = await import('@/lib/firebaseAdmin');
      db = adminDb;
    } catch {
      return true;
    }
  }
  if (!db) return true;

  try {
    const snap = await db.collection('System_Config').doc('MasterAPIs').get();
    if (!snap || !snap.exists) return true;
    const data = typeof snap.data === 'function' ? snap.data() : snap.data;
    if (data?.kill_switches?.codef_finance === false) return true;
    return false;
  } catch {
    return true;
  }
}

export async function isCodefCardEnabledFor(company_code: string, adminDbInstance?: any): Promise<boolean> {
  let db = adminDbInstance;
  if (db === undefined) {
    try {
      const { adminDb } = await import('@/lib/firebaseAdmin');
      db = adminDb;
    } catch {
      return false;
    }
  }
  if (!db || !company_code) return false;

  const killSwitchOn = await isKillSwitchActive(db);
  if (killSwitchOn) return false;

  let globalConfig: CodefConfig;
  try {
    globalConfig = await getCodefConfig(db, { bypassCache: !!adminDbInstance });
  } catch {
    return false;
  }
  if (!globalConfig.clientId || !globalConfig.clientSecret || !globalConfig.publicKey) {
    return false;
  }

  try {
    const tenantSnap = await db.collection('Companies').doc(company_code).collection('config').doc('apis').get();
    if (!tenantSnap || !tenantSnap.exists) return false;
    const tenantData = typeof tenantSnap.data === 'function' ? tenantSnap.data() : tenantSnap.data;
    return tenantData?.card_enabled === true;
  } catch {
    return false;
  }
}

export async function isBankCodefEnabledFor(company_code: string, adminDbInstance?: any): Promise<boolean> {
  let db = adminDbInstance;
  if (db === undefined) {
    try {
      const { adminDb } = await import('@/lib/firebaseAdmin');
      db = adminDb;
    } catch {
      return false;
    }
  }
  if (!db || !company_code) return false;

  const killSwitchOn = await isKillSwitchActive(db);
  if (killSwitchOn) return false;

  let globalConfig: CodefConfig;
  try {
    globalConfig = await getCodefConfig(db, { bypassCache: !!adminDbInstance });
  } catch {
    return false;
  }
  if (!globalConfig.clientId || !globalConfig.clientSecret || !globalConfig.publicKey) {
    return false;
  }

  try {
    const tenantSnap = await db.collection('Companies').doc(company_code).collection('config').doc('apis').get();
    if (!tenantSnap || !tenantSnap.exists) return false;
    const tenantData = typeof tenantSnap.data === 'function' ? tenantSnap.data() : tenantSnap.data;
    return tenantData?.bank_codef_enabled === true || tenantData?.bank_enabled === true;
  } catch {
    return false;
  }
}
