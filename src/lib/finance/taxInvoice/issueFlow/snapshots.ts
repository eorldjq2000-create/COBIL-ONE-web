import { z } from 'zod';
import { vatOf } from '@/lib/sales/orderAmounts';
import { validateBizNo } from '../validators';
import type { PartySnapshot, TaxInvoiceItem } from '../schema';
import { TaxFlowError } from './errors';

export const BuyerInputSchema = z.object({
  corp_num: z.string().min(10).max(20),
  corp_name: z.string().trim().min(1).max(70),
  ceo_name: z.string().trim().min(1).max(30),
  addr: z.string().trim().min(1).max(150),
  email: z.string().trim().max(100).optional(),
});
export type BuyerInput = z.infer<typeof BuyerInputSchema>;

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/** 공급자 사본 — 설정 > 회사 정보(document_profile) 에서 읽는다 */
export function supplierFromCompany(companyData: Record<string, unknown> | undefined): PartySnapshot {
  const raw = companyData?.document_profile;
  const dp = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const corpName = str(dp.company_name) || str(companyData?.company_name);
  const ceo = str(dp.ceo_name) || str(dp.ceo);
  const addr = str(dp.address);
  const biz = str(dp.biz_no);
  if (!corpName || !ceo || !addr || !biz) {
    throw new TaxFlowError('SUPPLIER_PROFILE_MISSING');
  }
  const checked = validateBizNo(biz);
  if (!checked.ok) throw new TaxFlowError('SUPPLIER_BIZ_NO_INVALID');
  const email = str(dp.email);
  return {
    corp_num: checked.bizNo,
    corp_name: corpName.slice(0, 70),
    ceo_name: ceo.slice(0, 30),
    addr: addr.slice(0, 150),
    ...(email ? { email: email.slice(0, 100) } : {}),
  };
}

export function buyerSnapshot(input: BuyerInput): PartySnapshot {
  const checked = validateBizNo(input.corp_num);
  if (!checked.ok) throw new TaxFlowError('BUYER_BIZ_NO_INVALID');
  const email = input.email ? input.email.trim() : '';
  return {
    corp_num: checked.bizNo,
    corp_name: input.corp_name,
    ceo_name: input.ceo_name,
    addr: input.addr,
    ...(email ? { email } : {}),
  };
}

/** 공급가액 1줄 품목(음수 공급가는 수량 -1) */
export function singleItem(name: string, supply: number): TaxInvoiceItem {
  const abs = Math.abs(supply);
  const tax = supply >= 0 ? vatOf(supply) : -vatOf(abs);
  return {
    name: (name.trim() || '공급가액').slice(0, 100),
    qty: supply < 0 ? -1 : 1,
    unit_price: abs,
    supply,
    tax,
  };
}

/** 팝빌 관리번호: 영문·숫자·하이픈 24자 이하, 시도마다 새 번호 */
export function mgtKeyFor(invoiceId: string, attempt: number): string {
  const base = invoiceId.replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
  return `${base}-${attempt}`;
}

export function isYmd(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}
