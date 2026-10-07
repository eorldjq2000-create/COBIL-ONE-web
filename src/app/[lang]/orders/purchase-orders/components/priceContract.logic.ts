import { toKstDateString } from '@/lib/kst';
import type { VendorItemPriceContract } from '@/types/priceMaster';

export interface PriceContractFormState {
  item_id: string;
  item_name?: string;
  vendor_id: string;
  contract_unit_price: number | string;
  currency?: string;
  moq?: number | string;
  lead_time_days?: number | string;
  valid_from?: string;
  valid_to?: string;
}

export type ContractStatus = 'ACTIVE' | 'EXPIRED' | 'SCHEDULED' | 'INACTIVE';

export const ALLOWED_CONTRACT_CURRENCIES = ['KRW', 'USD', 'JPY', 'CNY', 'EUR'] as const;

export function validateContractForm(
  form: PriceContractFormState,
  _todayKst = toKstDateString()
): string[] {
  const errors: string[] = [];

  if (!form.item_id || !form.item_id.trim()) {
    errors.push('EMPTY_ITEM_ID');
  }

  if (!form.vendor_id || !form.vendor_id.trim()) {
    errors.push('EMPTY_VENDOR_ID');
  }

  const price = typeof form.contract_unit_price === 'string'
    ? (form.contract_unit_price.trim() === '' ? NaN : Number(form.contract_unit_price))
    : form.contract_unit_price;

  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    errors.push('INVALID_UNIT_PRICE');
  }

  if (form.moq !== undefined && form.moq !== null && String(form.moq).trim() !== '') {
    const moqVal = Number(form.moq);
    if (!Number.isInteger(moqVal) || moqVal <= 0) {
      errors.push('INVALID_MOQ');
    }
  }

  if (form.lead_time_days !== undefined && form.lead_time_days !== null && String(form.lead_time_days).trim() !== '') {
    const ltVal = Number(form.lead_time_days);
    if (!Number.isInteger(ltVal) || ltVal < 0 || ltVal > 365) {
      errors.push('INVALID_LEAD_TIME');
    }
  }

  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  const hasValidFrom = form.valid_from !== undefined && form.valid_from !== null && form.valid_from.trim() !== '';
  const hasValidTo = form.valid_to !== undefined && form.valid_to !== null && form.valid_to.trim() !== '';

  if (hasValidFrom && !dateRegex.test(form.valid_from!.trim())) {
    errors.push('INVALID_VALID_FROM');
  }

  if (hasValidTo && !dateRegex.test(form.valid_to!.trim())) {
    errors.push('INVALID_VALID_TO');
  }

  if (hasValidFrom && hasValidTo && dateRegex.test(form.valid_from!.trim()) && dateRegex.test(form.valid_to!.trim())) {
    if (form.valid_to!.trim() < form.valid_from!.trim()) {
      errors.push('INVALID_DATE_RANGE');
    }
  }

  const currencyVal = form.currency || 'KRW';
  if (!ALLOWED_CONTRACT_CURRENCIES.includes(currencyVal as any)) {
    errors.push('INVALID_CURRENCY');
  }

  return errors;
}

export function contractStatus(
  c: Partial<VendorItemPriceContract>,
  todayKst = toKstDateString()
): ContractStatus {
  if (c.is_active === false) {
    return 'INACTIVE';
  }
  if (c.valid_to && c.valid_to < todayKst) {
    return 'EXPIRED';
  }
  if (c.valid_from && c.valid_from > todayKst) {
    return 'SCHEDULED';
  }
  return 'ACTIVE';
}
