// 팝빌 요청 조립 및 응답 매핑 순수 함수
import type { ProviderInvoice } from './providerInvoice';
import type { IssueResult, CancelResult, GetInfoResult, ProviderFail } from './provider';
import { failOf, invalidInput } from './provider';
import { normalizeApprovalNo } from './validators';
import {
  PATHS,
  OVERRIDE,
  INVOICE_FIXED,
  VENDOR_CODE_TABLE,
  STATE_TABLE,
  type VendorCategory,
} from './popbillSpec';

export interface PopbillRequest {
  method: 'GET' | 'POST';
  override: string | null;
  path: string;
  body: string | null;
}

export function buildIssueRequest(mgtKey: string, inv: ProviderInvoice): PopbillRequest | ProviderFail {
  if (!inv || inv.issueType !== '정발행' || inv.chargeDirection !== 'SELL') {
    return invalidInput('invoice');
  }
  if (!Array.isArray(inv.itemList) || inv.itemList.length >= 100) {
    return invalidInput('invoice');
  }

  const hasModify = inv.modifyCode !== undefined && inv.modifyCode !== null;
  const hasOrg = inv.orgConfirmNum !== undefined && inv.orgConfirmNum !== null;
  let orgCompact: string | null = null;

  if (hasModify || hasOrg) {
    if (!hasModify || !hasOrg) return invalidInput('invoice');
    if (typeof inv.modifyCode !== 'number' || !Number.isInteger(inv.modifyCode) || inv.modifyCode < 1 || inv.modifyCode > 6) {
      return invalidInput('invoice');
    }
    const norm = normalizeApprovalNo(inv.orgConfirmNum);
    if (!norm.ok) return invalidInput('invoice');
    orgCompact = norm.compact;
  }

  const taxType = inv.taxType === '영세율' ? INVOICE_FIXED.TAX_TYPE_ZERO : inv.taxType;
  const payload: Record<string, unknown> = {
    chargeDirection: INVOICE_FIXED.CHARGE_DIRECTION,
    purposeType: INVOICE_FIXED.PURPOSE_TYPE,
    invoiceeType: INVOICE_FIXED.INVOICEE_TYPE,
    taxType,
    issueType: inv.issueType,
    writeDate: inv.writeDate,
    supplyCostTotal: inv.supplyCostTotal,
    taxTotal: inv.taxTotal,
    totalAmount: inv.totalAmount,
    invoicerCorpNum: inv.invoicerCorpNum,
    invoicerCorpName: inv.invoicerCorpName,
    invoicerCEOName: inv.invoicerCEOName,
    invoicerAddr: inv.invoicerAddr,
    invoiceeCorpNum: inv.invoiceeCorpNum,
    invoiceeCorpName: inv.invoiceeCorpName,
    invoiceeCEOName: inv.invoiceeCEOName,
    invoiceeAddr: inv.invoiceeAddr,
    invoicerMgtKey: mgtKey,
    detailList: inv.itemList.map((it) => ({
      serialNum: it.serialNum,
      itemName: it.itemName,
      spec: it.spec,
      qty: it.qty,
      unitCost: it.unitCost,
      supplyCost: it.supplyCost,
      tax: it.tax,
    })),
  };

  const memo = (inv as unknown as Record<string, unknown>).memo;
  if (typeof memo === 'string' && memo.length > 0) payload.memo = memo;
  if (hasModify && orgCompact) {
    payload.modifyCode = inv.modifyCode;
    payload.orgNTSConfirmNum = orgCompact;
  }

  return {
    method: 'POST',
    override: OVERRIDE.ISSUE,
    path: PATHS.TAXINVOICE,
    body: JSON.stringify(payload),
  };
}

export function buildCancelIssueRequest(mgtKeyType: string, mgtKey: string, memo: string): PopbillRequest {
  return {
    method: 'POST',
    override: OVERRIDE.CANCEL_ISSUE,
    path: `${PATHS.TAXINVOICE}/${encodeURIComponent(mgtKeyType)}/${encodeURIComponent(mgtKey)}`,
    body: JSON.stringify({ memo }),
  };
}

export function buildInfoRequest(mgtKeyType: string, mgtKey: string): PopbillRequest {
  return {
    method: 'GET',
    override: null,
    path: `${PATHS.TAXINVOICE}/${encodeURIComponent(mgtKeyType)}/${encodeURIComponent(mgtKey)}`,
    body: null,
  };
}

export function classifyVendor(code: number): VendorCategory | null {
  return VENDOR_CODE_TABLE[String(code)] ?? null;
}

export function mapVendor(
  v: { code: number; message: string },
  ctx: 'write' | 'read-info'
): ProviderFail | { notFound: true } {
  const codeStr = String(v.code);
  const category = classifyVendor(v.code);
  const msg = v.message || '요청이 거부되었습니다';

  if (category === 'DUPLICATE') return failOf('DUPLICATE_MGT_KEY', false, v.message || '이미 등록된 관리번호입니다', { vendorCode: codeStr });
  if (category === 'NOT_FOUND') {
    if (ctx === 'read-info') return { notFound: true };
    return failOf('PROVIDER_REJECTED', false, v.message || '대상을 찾을 수 없습니다', { vendorCode: codeStr });
  }
  if (category === 'TOKEN_EXPIRED') return failOf('PROVIDER_AUTH', true, v.message || '인증이 만료되었습니다', { vendorCode: codeStr });
  if (category === 'AUTH') return failOf('PROVIDER_AUTH', false, v.message || '인증에 실패했습니다', { vendorCode: codeStr });
  if (category === 'POINTS') return failOf('POINTS_INSUFFICIENT', false, v.message || '포인트가 부족합니다', { vendorCode: codeStr });
  if (category === 'CERT') return failOf('CERT_NOT_REGISTERED', false, v.message || '공동인증서가 등록되지 않았습니다', { vendorCode: codeStr });
  return failOf('PROVIDER_REJECTED', false, msg, { vendorCode: codeStr });
}

export function mapIssueOk(body: any): IssueResult {
  if (!body || body.code !== 1) {
    return failOf('PROVIDER_REJECTED', false, body?.message || '발행 처리에 실패했습니다', {
      vendorCode: body?.code != null ? String(body.code) : null,
    });
  }
  let approvalCompact: string | null = null;
  if (typeof body.ntsConfirmNum === 'string') {
    const norm = normalizeApprovalNo(body.ntsConfirmNum);
    if (norm.ok) approvalCompact = norm.compact;
  }
  return { ok: true, ntsConfirmNum: approvalCompact };
}

export function mapCancelOk(body: any): CancelResult {
  if (!body || body.code !== 1) {
    return failOf('PROVIDER_REJECTED', false, body?.message || '취소 처리에 실패했습니다', {
      vendorCode: body?.code != null ? String(body.code) : null,
    });
  }
  return { ok: true };
}

export function mapInfoOk(body: any): GetInfoResult {
  if (typeof body?.stateCode !== 'number' || !Number.isInteger(body.stateCode)) {
    return failOf('UNKNOWN_STATE_CODE', true, '알 수 없는 상태 코드입니다', {
      vendorCode: body?.stateCode != null ? String(body.stateCode) : null,
    });
  }
  const entry = STATE_TABLE.find((e) => e.stateCode === body.stateCode);
  if (!entry) {
    return failOf('UNKNOWN_STATE_CODE', true, '알 수 없는 상태 코드입니다', { vendorCode: String(body.stateCode) });
  }

  const rawApproval = body.ntsconfirmNum ?? body.ntsConfirmNum;
  let approvalCompact: string | null = null;
  if (typeof rawApproval === 'string') {
    const norm = normalizeApprovalNo(rawApproval);
    if (norm.ok) approvalCompact = norm.compact;
  }

  if (entry.stateCode === 304 && !approvalCompact) {
    return failOf('BAD_RESPONSE', true, '국세청 승인번호가 올바르지 않습니다');
  }

  const ntsResultCode = body.ntsresult != null ? String(body.ntsresult) : null;
  return {
    ok: true,
    notFound: false,
    state: {
      stateCode: entry.stateCode,
      ntsStatus: entry.ntsStatus,
      ntsConfirmNum: approvalCompact,
      ntsResultCode,
      reverse: entry.reverse,
    },
  };
}
