import { toHalfWidth, validateBusinessRegNoChecksum } from '@/lib/hr/insurance/profileSchema';
import { validateRecipient, type Recipient } from '@/lib/logistics/issue/recipient';
import { z } from 'zod';

export const ALLOWED_CARRIER_CODES = ['EPOST', 'CJ', 'HANJIN', 'LOTTE', 'LOGEN'] as const;
export type AllowedCarrierCode = (typeof ALLOWED_CARRIER_CODES)[number];

export const ALLOWED_ISSUERS = ['epost', 'goodsflow'] as const;
export type AllowedIssuer = (typeof ALLOWED_ISSUERS)[number];

export const ALLOWED_FARE_TYPES = ['CREDIT', 'COLLECT'] as const;
export type AllowedFareType = (typeof ALLOWED_FARE_TYPES)[number];

export interface ContractCreateInput {
  carrier_code: AllowedCarrierCode;
  issuer: AllowedIssuer;
  biz_reg_no: string;
  contract_code: string;
  customer_no?: string;
  sender: Recipient;
  default_fare_type: AllowedFareType;
}

export interface ContractUpdateInput {
  updated_at: string;
  active?: boolean;
  issuer?: AllowedIssuer;
  biz_reg_no?: string;
  contract_code?: string;
  customer_no?: string | null;
  sender?: Recipient;
  default_fare_type?: AllowedFareType;
}

export type ParseContractInputResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400; code: string; message: string };

const createSchema = z
  .object({
    carrier_code: z.enum(ALLOWED_CARRIER_CODES),
    issuer: z.enum(ALLOWED_ISSUERS),
    biz_reg_no: z.string(),
    contract_code: z.string(),
    customer_no: z.string().optional(),
    sender: z.record(z.string(), z.unknown()),
    default_fare_type: z.enum(ALLOWED_FARE_TYPES).optional().default('CREDIT'),
  })
  .strict();

const updateSchema = z
  .object({
    updated_at: z.string(),
    active: z.boolean().optional(),
    issuer: z.enum(ALLOWED_ISSUERS).optional(),
    biz_reg_no: z.string().optional(),
    contract_code: z.string().optional(),
    customer_no: z.string().nullable().optional(),
    sender: z.record(z.string(), z.unknown()).optional(),
    default_fare_type: z.enum(ALLOWED_FARE_TYPES).optional(),
  })
  .strict();

export function normalizeBizRegNo(raw: string): string | null {
  const half = toHalfWidth(raw);
  const digitsOnly = half.replace(/[\s\-\uFF0D\u2010-\u2015]+/g, '');
  if (!/^\d{10}$/.test(digitsOnly)) {
    return null;
  }
  if (!validateBusinessRegNoChecksum(digitsOnly)) {
    return null;
  }
  return digitsOnly;
}

export function parseContractCreateInput(body: unknown): ParseContractInputResult<ContractCreateInput> {
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: '허용되지 않은 필드가 있거나 형식이 잘못되었습니다.' };
  }

  const { carrier_code, issuer, biz_reg_no, contract_code, customer_no, sender, default_fare_type } = parsed.data;

  if (carrier_code !== 'EPOST' && issuer !== 'goodsflow') {
    return { ok: false, status: 400, code: 'ISSUER_NOT_SUPPORTED', message: '우체국 외 택배사는 goodsflow만 지원합니다.' };
  }

  const normalizedBizNo = normalizeBizRegNo(biz_reg_no);
  if (!normalizedBizNo) {
    return { ok: false, status: 400, code: 'INVALID_BIZ_NO', message: '사업자등록번호 검증에 실패했습니다.' };
  }

  if (!/^[A-Za-z0-9-]{1,30}$/.test(contract_code)) {
    return { ok: false, status: 400, code: 'INVALID_CONTRACT_CODE', message: '계약코드는 1~30자 영숫자 및 하이픈이어야 합니다.' };
  }

  if (carrier_code === 'EPOST') {
    if (!customer_no || !/^[A-Za-z0-9]{1,20}$/.test(customer_no)) {
      return { ok: false, status: 400, code: 'CUSTOMER_NO_REQUIRED', message: '우체국 계약은 1~20자리 고객번호가 필수입니다.' };
    }
  } else if (customer_no && !/^[A-Za-z0-9]{1,20}$/.test(customer_no)) {
    return { ok: false, status: 400, code: 'INVALID_CUSTOMER_NO', message: '고객번호는 1~20자리 영숫자여야 합니다.' };
  }

  const senderResult = validateRecipient(sender);
  if (!senderResult.ok) {
    return { ok: false, status: 400, code: 'INVALID_SENDER', message: '보내는 사람 정보가 올바르지 않습니다.' };
  }

  return {
    ok: true,
    data: {
      carrier_code,
      issuer,
      biz_reg_no: normalizedBizNo,
      contract_code,
      customer_no: customer_no || undefined,
      sender: senderResult.value,
      default_fare_type,
    },
  };
}

export function parseContractUpdateInput(
  carrierCode: AllowedCarrierCode,
  body: unknown
): ParseContractInputResult<ContractUpdateInput> {
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, status: 400, code: 'INVALID_INPUT', message: '허용되지 않은 필드가 있거나 형식이 잘못되었습니다.' };
  }

  const data = parsed.data;
  if (!data.updated_at || data.updated_at.trim().length === 0) {
    return { ok: false, status: 400, code: 'UPDATED_AT_REQUIRED', message: 'updated_at은 필수입니다.' };
  }

  if (data.issuer) {
    if (carrierCode !== 'EPOST' && data.issuer !== 'goodsflow') {
      return { ok: false, status: 400, code: 'ISSUER_NOT_SUPPORTED', message: '우체국 외 택배사는 goodsflow만 지원합니다.' };
    }
  }

  let normalizedBizNo: string | undefined;
  if (data.biz_reg_no !== undefined) {
    const res = normalizeBizRegNo(data.biz_reg_no);
    if (!res) {
      return { ok: false, status: 400, code: 'INVALID_BIZ_NO', message: '사업자등록번호 검증에 실패했습니다.' };
    }
    normalizedBizNo = res;
  }

  if (data.contract_code !== undefined) {
    if (!/^[A-Za-z0-9-]{1,30}$/.test(data.contract_code)) {
      return { ok: false, status: 400, code: 'INVALID_CONTRACT_CODE', message: '계약코드는 1~30자 영숫자 및 하이픈이어야 합니다.' };
    }
  }

  if (data.customer_no !== undefined && data.customer_no !== null) {
    if (!/^[A-Za-z0-9]{1,20}$/.test(data.customer_no)) {
      return { ok: false, status: 400, code: 'INVALID_CUSTOMER_NO', message: '고객번호는 1~20자리 영숫자여야 합니다.' };
    }
  }

  let validatedSender: Recipient | undefined;
  if (data.sender !== undefined) {
    const senderResult = validateRecipient(data.sender);
    if (!senderResult.ok) {
      return { ok: false, status: 400, code: 'INVALID_SENDER', message: '보내는 사람 정보가 올바르지 않습니다.' };
    }
    validatedSender = senderResult.value;
  }

  return {
    ok: true,
    data: {
      updated_at: data.updated_at,
      active: data.active,
      issuer: data.issuer,
      biz_reg_no: normalizedBizNo,
      contract_code: data.contract_code,
      customer_no: data.customer_no,
      sender: validatedSender,
      default_fare_type: data.default_fare_type,
    },
  };
}
