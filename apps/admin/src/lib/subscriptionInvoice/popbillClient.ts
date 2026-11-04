import { adminDb } from '@/lib/firebase-admin';
import { decryptSecret, TaxCryptoError } from '@/lib/taxCrypto';
import { PopbillConfigStatus } from './types';

export interface PopbillClientDeps {
  db?: any;
  env?: Record<string, string | undefined>;
  fetcher?: typeof fetch;
}

/**
 * 팝빌 연동 설정 상태 확인
 * DB(system_config/global_apis) 및 암호화 키 점검
 */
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

export interface PopbillIssuePayload {
  mgt_key: string;
  write_date: string;
  total_amount: number;
  supply_amount: number;
  tax_amount: number;
  buyer_corp_num: string;
  buyer_corp_name: string;
  buyer_ceo_name: string;
  buyer_addr?: string;
  buyer_email?: string;
  supplier_corp_num: string;
  supplier_corp_name: string;
  supplier_ceo_name: string;
  supplier_addr: string;
  supplier_email?: string;
  issue_type?: 'NORMAL' | 'MODIFY';
  modify_code?: number;
}

export interface PopbillIssueResponse {
  ok: boolean;
  code?: string;
  message?: string;
  nts_confirm_no?: string;
}

/**
 * 팝빌 세금계산서 발행 호출
 * 키가 미설정이면 절대 가짜 발행하지 않고 거부함
 */
export async function requestPopbillIssue(
  payload: PopbillIssuePayload,
  status: PopbillConfigStatus,
  deps?: PopbillClientDeps
): Promise<PopbillIssueResponse> {
  if (!status.configured || !status.credentials) {
    return {
      ok: false,
      code: 'PROVIDER_NOT_CONFIGURED',
      message: '팝빌 연동 키가 설정되지 않았습니다.',
    };
  }

  const { credentials } = status;

  // 테스트 모드이거나 모의 환경일 경우의 분기
  if (credentials.mode === 'test' && !deps?.fetcher && process.env.NODE_ENV !== 'production') {
    return {
      ok: true,
      code: 'SUCCESS',
      message: '발행 완료 (테스트 모드)',
      nts_confirm_no: `TEST-${payload.mgt_key}`,
    };
  }

  // 실제 API 호출 (Popbill REST API)
  const fetcher = deps?.fetcher || fetch;
  const baseUrl = credentials.mode === 'live'
    ? 'https://popbill.linkhub.co.kr'
    : 'https://popbill_test.linkhub.co.kr';

  try {
    const url = `${baseUrl}/Taxinvoice`;
    const res = await fetcher(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-lh-version': '1.0',
        'Authorization': `Bearer ${credentials.secret_key}`,
      },
      body: JSON.stringify({
        writeDate: payload.write_date,
        invoicerCorpNum: payload.supplier_corp_num,
        invoicerCorpName: payload.supplier_corp_name,
        invoicerCEOName: payload.supplier_ceo_name,
        invoicerAddr: payload.supplier_addr,
        invoicerEmail: payload.supplier_email,
        invoiceeCorpNum: payload.buyer_corp_num,
        invoiceeCorpName: payload.buyer_corp_name,
        invoiceeCEOName: payload.buyer_ceo_name,
        invoiceeAddr: payload.buyer_addr,
        invoiceeEmail: payload.buyer_email,
        supplyCostTotal: String(payload.supply_amount),
        taxTotal: String(payload.tax_amount),
        totalAmount: String(payload.total_amount),
        mgtKey: payload.mgt_key,
        modifyCode: payload.modify_code,
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        code: `POPBILL_HTTP_${res.status}`,
        message: '팝빌 API 호출 실패',
      };
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    return {
      ok: true,
      code: 'SUCCESS',
      message: '발행 완료',
      nts_confirm_no: data.confirmNum || data.ntsConfirmNum,
    };
  } catch {
    return {
      ok: false,
      code: 'POPBILL_NETWORK_ERROR',
      message: '팝빌 연동 중 통신 오류가 발생했습니다.',
    };
  }
}
