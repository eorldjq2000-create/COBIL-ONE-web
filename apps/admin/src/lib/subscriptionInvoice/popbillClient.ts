import { adminDb } from '@/lib/firebase-admin';
import { decryptSecret, TaxCryptoError } from '@/lib/taxCrypto';
import { PopbillConfigStatus } from './types';
import { getPopbillSessionToken } from './popbillAuth';
import { COBIL_SUPPLIER_INFO } from './supplierInfo';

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
  org_nts_confirm_no?: string;
  item_name?: string;
}

export interface PopbillIssueResponse {
  ok: boolean;
  code?: string;
  vendor_code?: number;
  message?: string;
  nts_confirm_no?: string;
}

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
  if (credentials.mode === 'test' && !deps?.fetcher && process.env.NODE_ENV !== 'production') {
    return {
      ok: true,
      code: 'SUCCESS',
      message: '발행 완료 (테스트 모드)',
      nts_confirm_no: `TEST-${payload.mgt_key}`,
    };
  }

  const fetcher = deps?.fetcher || fetch;
  const baseUrl = credentials.mode === 'live'
    ? 'https://popbill.linkhub.co.kr'
    : 'https://popbill-test.linkhub.co.kr';

  try {
    const sessionToken = await getPopbillSessionToken({
      linkId: credentials.link_id,
      secretKey: credentials.secret_key,
      corpNum: payload.supplier_corp_num,
      mode: credentials.mode,
      fetcher,
      nowMs: deps?.nowMs,
    });

    const isModify = payload.issue_type === 'MODIFY';
    const bodyObj: Record<string, unknown> = {
      chargeDirection: '정과금',
      purposeType: '영수',
      invoiceeType: '사업자',
      taxType: '과세',
      issueType: '정발행',
      writeDate: payload.write_date,
      invoicerCorpNum: payload.supplier_corp_num.replace(/[^0-9]/g, ''),
      invoicerCorpName: payload.supplier_corp_name,
      invoicerCEOName: payload.supplier_ceo_name,
      invoicerAddr: payload.supplier_addr,
      invoicerEmail: payload.supplier_email,
      invoiceeCorpNum: payload.buyer_corp_num.replace(/[^0-9]/g, ''),
      invoiceeCorpName: payload.buyer_corp_name,
      invoiceeCEOName: payload.buyer_ceo_name,
      invoiceeAddr: payload.buyer_addr,
      invoiceeEmail: payload.buyer_email,
      invoicerMgtKey: payload.mgt_key,
      supplyCostTotal: String(payload.supply_amount),
      taxTotal: String(payload.tax_amount),
      totalAmount: String(payload.total_amount),
      detailList: [
        {
          serialNum: 1,
          itemName: payload.item_name || 'COBIL-ONE 월간 구독료',
          supplyCost: String(payload.supply_amount),
          tax: String(payload.tax_amount),
        },
      ],
    };

    if (isModify && payload.org_nts_confirm_no) {
      bodyObj.modifyCode = payload.modify_code ?? 1;
      bodyObj.orgNTSConfirmNum = payload.org_nts_confirm_no.replace(/[^0-9]/g, '');
    }

    const res = await fetcher(`${baseUrl}/Taxinvoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
        'X-HTTP-Method-Override': 'ISSUE',
        'X-LH-Version': '2.0',
        'Authorization': `Bearer ${sessionToken}`,
      },
      body: JSON.stringify(bodyObj),
    });

    const text = await res.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { data = null; }

    if (res.status === 200 && data) {
      if (data.code === 1 || data.confirmNum || data.ntsConfirmNum) {
        return {
          ok: true,
          code: 'SUCCESS',
          message: data.message || '발행 완료',
          nts_confirm_no: data.confirmNum || data.ntsConfirmNum || data.ntsconfirmNum,
        };
      }
      if ([-11001038, -11001039, -11010029].includes(data.code)) {
        return {
          ok: false,
          code: 'DUPLICATE_MGT_KEY',
          vendor_code: data.code,
          message: data.message || '이미 등록된 관리번호입니다.',
        };
      }
      return {
        ok: false,
        code: `POPBILL_${data.code}`,
        vendor_code: data.code,
        message: data.message || '팝빌 발행 실패',
      };
    }

    return {
      ok: false,
      code: `POPBILL_HTTP_${res.status}`,
      message: data?.message || '팝빌 API 호출 실패',
    };
  } catch (err: any) {
    return {
      ok: false,
      code: 'POPBILL_NETWORK_ERROR',
      message: err.message || '팝빌 연동 중 통신 오류가 발생했습니다.',
    };
  }
}

export async function getPopbillInvoiceInfo(
  mgtKey: string,
  status: PopbillConfigStatus,
  deps?: PopbillClientDeps,
  corpNum?: string
): Promise<{ ok: boolean; stateCode?: number; ntsConfirmNum?: string; notFound?: boolean; message?: string }> {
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

  const actualCorpNum = corpNum || COBIL_SUPPLIER_INFO.corp_num;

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
