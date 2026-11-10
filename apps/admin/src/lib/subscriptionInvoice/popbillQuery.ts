import { adminDb } from '@/lib/firebase-admin';
import { decryptSecret, TaxCryptoError } from '@/lib/taxCrypto';
import { PopbillConfigStatus } from './types';
import { getPopbillSessionToken } from './popbillAuth';
import { getSupplierInfo } from './supplierInfo';

export interface PopbillClientDeps {
  db?: any;
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
  nowMs?: () => number;
}

export async function getPopbillConfigStatus(
  deps?: PopbillClientDeps
): Promise<PopbillConfigStatus> {
  const db = deps?.db || adminDb;
  const env = deps?.env || process.env;

  try {
    const docSnap = await db.collection('system_config').doc('global_apis').get();
    if (!docSnap.exists) {
      return { configured: false, reason: 'GLOBAL_APIS_NOT_FOUND' };
    }

    const data = docSnap.data() || {};
    const link_id = typeof data.popbill_id === 'string' ? data.popbill_id.trim() : '';
    const secret_enc = typeof data.popbill_auth_key_enc === 'string' ? data.popbill_auth_key_enc.trim() : '';
    const mode = data.popbill_mode === 'live' ? 'live' : 'test';

    if (!link_id || !secret_enc) {
      return { configured: false, reason: 'KEY_NOT_CONFIGURED' };
    }

    let secret_key: string;
    try {
      secret_key = decryptSecret(secret_enc, env);
    } catch (err: unknown) {
      const code = err instanceof TaxCryptoError ? err.code : 'DECRYPT_FAILED';
      return { configured: false, reason: `DECRYPT_FAILED:${code}` };
    }

    return {
      configured: true,
      credentials: {
        link_id,
        secret_key,
        mode,
      },
    };
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : 'CHECK_FAILED';
    return { configured: false, reason };
  }
}

export async function getPopbillInvoiceInfo(
  mgtKey: string,
  status: PopbillConfigStatus,
  deps?: PopbillClientDeps,
  corpNum?: string
): Promise<{ ok: boolean; stateCode?: number; ntsConfirmNum?: string; notFound?: boolean; message?: string }> {
  const supplier = getSupplierInfo(deps?.env);
  if (!supplier) return { ok: false, message: 'SUPPLIER_NOT_CONFIGURED' };
  if (!status.configured || !status.credentials) {
    return { ok: false, message: '키 미설정' };
  }
  const { credentials } = status;
  if (credentials.mode === 'test' && !deps?.fetcher && process.env.NODE_ENV !== 'production') {
    return { ok: false, notFound: true, message: '테스트 모드 기본 조회' };
  }

  const fetcher = deps?.fetcher || fetch;
  const baseUrl = credentials.mode === 'live'
    ? 'https://popbill.linkhub.co.kr'
    : 'https://popbill-test.linkhub.co.kr';

  const actualCorpNum = corpNum || supplier.corp_num;

  try {
    const sessionToken = await getPopbillSessionToken({
      linkId: credentials.link_id,
      secretKey: credentials.secret_key,
      corpNum: actualCorpNum,
      mode: credentials.mode,
      fetcher,
      nowMs: deps?.nowMs,
    });

    const res = await fetcher(`${baseUrl}/Taxinvoice/SELL/${encodeURIComponent(mgtKey)}`, {
      method: 'GET',
      headers: {
        'X-LH-Version': '2.0',
        'Authorization': `Bearer ${sessionToken}`,
      },
    });

    const text = await res.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { data = null; }

    if (res.status === 200 && data) {
      if (typeof data.stateCode === 'number') {
        return {
          ok: true,
          stateCode: data.stateCode,
          ntsConfirmNum: data.ntsConfirmNum || data.ntsconfirmNum,
          message: data.message,
        };
      }
    }
    if (res.status === 404 || data?.code === -11000005) {
      return { ok: false, notFound: true, message: '등록되지 않은 관리번호' };
    }
    return { ok: false, message: data?.message || '조회 실패' };
  } catch (err: any) {
    return { ok: false, message: err.message || '통신 오류' };
  }
}
