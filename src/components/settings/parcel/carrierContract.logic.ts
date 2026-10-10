import { isAuditManager } from '@/utils/permissions/auditManager';
import {
  parseContractCreateInput,
  parseContractUpdateInput,
  type AllowedCarrierCode,
  ALLOWED_CARRIER_CODES,
} from '@/lib/logistics/parcel/contractInput';

export type { AllowedCarrierCode };
export type CarrierCode = AllowedCarrierCode;
export type ContractIssuer = 'epost' | 'goodsflow';
export type FareType = 'CREDIT' | 'COLLECT';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Contract {
  carrier_code: AllowedCarrierCode; issuer: 'epost' | 'goodsflow';
  biz_reg_no: string; contract_code: string; customer_no?: string;
  sender: { name: string; phone: string; zip: string; address: string; address_detail?: string };
  default_fare_type: 'CREDIT' | 'COLLECT'; approval: 'PENDING' | 'APPROVED' | 'REJECTED';
  approval_message: string; approval_checked_at: string | null;
  active: boolean; has_secret: boolean; updated_at: string;
}

export interface ContractForm {
  carrier_code: AllowedCarrierCode; issuer: 'epost' | 'goodsflow';
  biz_reg_no: string; contract_code: string; customer_no: string;
  name: string; phone: string; zip: string; address: string; address_detail: string;
  default_fare_type: 'CREDIT' | 'COLLECT';
}

export function canManageContractsUi(appUser: unknown): boolean {
  return isAuditManager(appUser);
}
export const CARRIER_CODES: AllowedCarrierCode[] = ['EPOST', 'CJ', 'HANJIN', 'LOTTE', 'LOGEN'];

export function carrierLabel(code: AllowedCarrierCode, t: (k: string) => string): string {
  switch (code) {
    case 'EPOST': return t('우체국');
    case 'CJ': return t('CJ');
    case 'HANJIN': return t('한진');
    case 'LOTTE': return t('롯데');
    case 'LOGEN': return t('로젠');
  }
}
export function issuerLabel(issuer: 'epost' | 'goodsflow', t: (k: string) => string): string {
  return issuer === 'epost' ? t('우체국 직접') : t('굿스플로 대행');
}
export function fareLabel(fare: 'CREDIT' | 'COLLECT', t: (k: string) => string): string {
  return fare === 'CREDIT' ? t('신용(월정산)') : t('착불');
}
export function issuerOptions(code: AllowedCarrierCode): ('epost' | 'goodsflow')[] {
  return code === 'EPOST' ? ['epost', 'goodsflow'] : ['goodsflow'];
}
export function addableCarriers(contracts: Contract[]): AllowedCarrierCode[] {
  const activeCodes = new Set(contracts.filter((c) => c.active === true).map((c) => c.carrier_code));
  return CARRIER_CODES.filter((code) => !activeCodes.has(code));
}
export function approvalMessageText(msg: string | null | undefined, t: (k: string) => string): string {
  if (!msg) return '';
  if (msg === '업체 승인 대기') return t('업체 승인 대기');
  if (msg === '확인 실패, 잠시 후 다시') return t('확인 실패, 잠시 후 다시');
  if (msg === '제공자 키가 등록되지 않았습니다.') return t('제공자 키가 등록되지 않았습니다.');
  return msg.slice(0, 200);
}
export function statusBadge(
  c: Contract,
  t: (k: string) => string
): { kind: 'APPROVED' | 'PENDING' | 'REJECTED' | 'INACTIVE'; label: string; detail: string | null } {
  if (!c.active) return { kind: 'INACTIVE', label: t('해지됨'), detail: null };
  const d = approvalMessageText(c.approval_message, t);
  const detail = d.length > 0 ? d : null;
  if (c.approval === 'APPROVED') return { kind: 'APPROVED', label: t('승인됨'), detail: null };
  if (c.approval === 'PENDING') return { kind: 'PENDING', label: t('승인 대기'), detail };
  return { kind: 'REJECTED', label: t('반려됨'), detail };
}
export function formatKstMdHm(ms: number): string {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const v = (k: string) => parts.find((p) => p.type === k)?.value ?? '';
  return `${v('month')}-${v('day')} ${v('hour')}:${v('minute')}`;
}
export function checkedAtLabel(iso: string | null | undefined, t: (k: string) => string): string {
  if (!iso) return t('아직 확인 전');
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? t('아직 확인 전') : t('마지막 확인 {time}').replace('{time}', formatKstMdHm(ms));
}
export function summaryText(
  parcel: { tracking_provider: 'taekbae' | 'sweettracker' | null; approved_contracts: number } | null | undefined,
  t: (k: string) => string
): string {
  if (!parcel) return '';
  const tracking = parcel.tracking_provider === 'sweettracker' ? t('조회: 스윗트래커 연결됨')
    : parcel.tracking_provider === 'taekbae' ? t('조회: 택배 API 연결됨') : t('조회: 연결 안 됨');
  const issue = t('발행: 승인된 계약 {n}개').replace('{n}', String(parcel.approved_contracts));
  return `${tracking} · ${issue}`;
}

export function emptyForm(code: AllowedCarrierCode): ContractForm {
  return {
    carrier_code: code, issuer: issuerOptions(code)[0],
    biz_reg_no: '', contract_code: '', customer_no: '',
    name: '', phone: '', zip: '', address: '', address_detail: '',
    default_fare_type: 'CREDIT',
  };
}
export function formFromContract(c: Contract): ContractForm {
  return {
    carrier_code: c.carrier_code, issuer: c.issuer,
    biz_reg_no: '', contract_code: '', customer_no: '',
    name: c.sender?.name ?? '', phone: c.sender?.phone ?? '', zip: c.sender?.zip ?? '',
    address: c.sender?.address ?? '', address_detail: c.sender?.address_detail ?? '',
    default_fare_type: c.default_fare_type ?? 'CREDIT',
  };
}

export function buildCreateBody(form: ContractForm): Record<string, unknown> {
  const sDetail = form.address_detail.trim();
  const cNo = form.customer_no.trim();
  return {
    carrier_code: form.carrier_code, issuer: form.issuer,
    biz_reg_no: form.biz_reg_no.trim(), contract_code: form.contract_code.trim(),
    ...(cNo ? { customer_no: cNo } : {}),
    sender: {
      name: form.name.trim(), phone: form.phone.trim(), zip: form.zip.trim(), address: form.address.trim(),
      ...(sDetail ? { address_detail: sDetail } : {}),
    },
    default_fare_type: form.default_fare_type,
  };
}
export function validateCreate(form: ContractForm): { ok: true; body: Record<string, unknown> } | { ok: false; code: string } {
  const body = buildCreateBody(form);
  const parsed = parseContractCreateInput(body);
  return parsed.ok ? { ok: true, body } : { ok: false, code: parsed.code };
}

export function buildPatchBody(
  form: ContractForm,
  c: Contract
): { ok: true; body: Record<string, unknown> } | { ok: false; code: 'NO_CHANGE' | string } {
  const body: Record<string, unknown> = { updated_at: c.updated_at };
  let changed = false;
  const [biz, contract, customer] = [form.biz_reg_no.trim(), form.contract_code.trim(), form.customer_no.trim()];
  if (biz) { body.biz_reg_no = biz; changed = true; }
  if (contract) { body.contract_code = contract; changed = true; }
  if (customer) { body.customer_no = customer; changed = true; }
  if (form.issuer !== c.issuer) { body.issuer = form.issuer; changed = true; }
  const s = {
    name: form.name.trim(), phone: form.phone.trim(), zip: form.zip.trim(), address: form.address.trim(),
    ...(form.address_detail.trim() ? { address_detail: form.address_detail.trim() } : {}),
  };
  const diffSender = s.name !== (c.sender?.name ?? '') || s.phone !== (c.sender?.phone ?? '') ||
    s.zip !== (c.sender?.zip ?? '') || s.address !== (c.sender?.address ?? '') ||
    form.address_detail.trim() !== (c.sender?.address_detail ?? '');
  if (diffSender) { body.sender = s; changed = true; }
  if (form.default_fare_type !== c.default_fare_type) {
    body.default_fare_type = form.default_fare_type; changed = true;
  }
  if (!changed) return { ok: false, code: 'NO_CHANGE' };
  const parsed = parseContractUpdateInput(c.carrier_code, body);
  return parsed.ok ? { ok: true, body } : { ok: false, code: parsed.code };
}

export function contractErrorText(code: string | undefined, t: (k: string) => string): string {
  switch (code) {
    case 'CONTRACT_FORBIDDEN': return t('권한이 없습니다');
    case 'INVALID_BIZ_NO': return t('사업자번호가 올바르지 않습니다');
    case 'INVALID_CONTRACT_CODE': return t('계약코드는 1~30자 영문·숫자·하이픈이어야 합니다');
    case 'CUSTOMER_NO_REQUIRED': return t('우체국은 고객번호가 필요합니다');
    case 'INVALID_CUSTOMER_NO': return t('고객번호는 1~20자 영문·숫자여야 합니다');
    case 'INVALID_SENDER': return t('보내는 사람 정보를 확인하세요(전화번호 9~12자리, 우편번호 5자리, 주소 5자 이상)');
    case 'ISSUER_NOT_SUPPORTED': return t('우체국 외 택배사는 굿스플로 대행만 쓸 수 있습니다');
    case 'CONTRACT_EXISTS': return t('이미 등록된 택배사입니다');
    case 'CONTRACT_CHANGED': return t('다른 곳에서 먼저 바뀌었습니다. 목록을 새로 불러옵니다');
    case 'ISSUES_IN_PROGRESS': return t('진행 중인 발행이 있어 해지할 수 없습니다. 결과가 정리된 뒤 다시 시도하세요');
    case 'CONTRACT_NOT_FOUND': case 'CARRIER_NOT_FOUND': return t('계약을 찾을 수 없습니다');
    case 'RATE_LIMITED': return t('요청이 너무 많습니다. 잠시 후 다시 시도하세요');
    case 'NO_CHANGE': return t('바뀐 내용이 없습니다');
    case 'INVALID_INPUT': case 'INVALID_JSON': case 'UPDATED_AT_REQUIRED':
    case 'INVALID_IDEMPOTENCY_KEY': case 'IDEMPOTENCY_KEY_REUSED': case 'IDEMPOTENCY_SCHEMA_MISMATCH':
      return t('요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요');
    default: return t('처리 중 오류가 발생했습니다');
  }
}

export function parseContractError(json: unknown): string | undefined {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined;
  const err = (json as Record<string, unknown>).error;
  return typeof err === 'string' && /^[A-Z][A-Z_]+$/.test(err) ? err : undefined;
}

export function fieldOfError(code: string | undefined): 'biz_reg_no' | 'contract_code' | 'customer_no' | 'sender' | 'issuer' | null {
  if (code === 'INVALID_BIZ_NO') return 'biz_reg_no';
  if (code === 'INVALID_CONTRACT_CODE') return 'contract_code';
  if (code === 'CUSTOMER_NO_REQUIRED' || code === 'INVALID_CUSTOMER_NO') return 'customer_no';
  if (code === 'INVALID_SENDER') return 'sender';
  if (code === 'ISSUER_NOT_SUPPORTED') return 'issuer';
  return null;
}
