export type VatDirection = 'SALES' | 'PURCHASE';
export type VatTaxType = 'TAXABLE' | 'ZERO_RATE' | 'EXEMPT';

export interface VatInput {
  id: string;
  direction: VatDirection;
  taxType: VatTaxType;
  deductible: boolean;
  taxCodeId: string;
  supplyAmount: string;
  taxAmount: string;
}

export interface VatGroup {
  direction: VatDirection;
  taxType: VatTaxType;
  deductible: boolean;
  supplyAmount: bigint;
  taxAmount: bigint;
  deductibleTax: bigint;
  count: number;
}

const ZERO = BigInt(0);
const MIN = BigInt('-9223372036854775808');
const MAX = BigInt('9223372036854775807');

export function checkedWon(amount: bigint): bigint {
  if (amount < MIN || amount > MAX) throw new Error('VAT_AMOUNT_OUT_OF_RANGE');
  return amount;
}

function parseWon(value: string): bigint {
  if (typeof value !== 'string' || !/^-?\d{1,19}$/.test(value)) {
    throw new Error('VAT_INVALID_AMOUNT');
  }
  return checkedWon(BigInt(value));
}

// Adapted from src/lib/finance/vatParser.ts:80-106: signed sums and sales minus input VAT.
// The legacy function aggregates stored won; it never derives tax again from a rate.
export function calculateVat(inputs: readonly VatInput[]) {
  const summary = {
    salesSupply: ZERO, salesVat: ZERO, purchaseSupply: ZERO, purchaseVat: ZERO,
    deductibleVat: ZERO, nonDeductibleVat: ZERO, netVatPayable: ZERO,
  };
  const groups = new Map<string, VatGroup>();
  const ids = new Set<string>();
  const lines = inputs.map((input) => {
    if (!input.id || ids.has(input.id) || !input.taxCodeId ||
        !['SALES', 'PURCHASE'].includes(input.direction) ||
        !['TAXABLE', 'ZERO_RATE', 'EXEMPT'].includes(input.taxType) ||
        typeof input.deductible !== 'boolean') throw new Error('VAT_INVALID_SOURCE');
    ids.add(input.id);
    const supplyAmount = parseWon(input.supplyAmount);
    const taxAmount = parseWon(input.taxAmount);
    if (input.taxType !== 'TAXABLE' && taxAmount !== ZERO) throw new Error('VAT_INVALID_TAX');
    const deductibleTax = input.direction === 'PURCHASE' && input.deductible ? taxAmount : ZERO;
    if (input.direction === 'SALES') {
      summary.salesSupply += supplyAmount;
      summary.salesVat += taxAmount;
    } else {
      summary.purchaseSupply += supplyAmount;
      summary.purchaseVat += taxAmount;
      summary.deductibleVat += deductibleTax;
      summary.nonDeductibleVat += taxAmount - deductibleTax;
    }
    const key = `${input.direction}:${input.taxType}:${input.deductible}`;
    const group = groups.get(key) ?? {
      direction: input.direction, taxType: input.taxType, deductible: input.deductible,
      supplyAmount: ZERO, taxAmount: ZERO, deductibleTax: ZERO, count: 0,
    };
    group.supplyAmount += supplyAmount;
    group.taxAmount += taxAmount;
    group.deductibleTax += deductibleTax;
    group.count++;
    groups.set(key, group);
    return { ...input, supplyAmount, taxAmount, deductibleTax };
  });
  summary.netVatPayable = summary.salesVat - summary.deductibleVat;
  Object.values(summary).forEach(checkedWon);
  for (const group of groups.values()) {
    [group.supplyAmount, group.taxAmount, group.deductibleTax].forEach(checkedWon);
  }
  return { summary, groups: [...groups.values()], lines };
}

export function serializeVat<T>(value: T): unknown {
  return JSON.parse(JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? String(item) : item));
}
