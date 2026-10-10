export interface FreightCostLike {
  type: 'OWN' | 'HIRED' | 'PARCEL';
  vendor_name?: string | null;
  amount?: number | null;
  billed_amount?: number | null;
  confirmed?: boolean;
}

export interface FreightSummaryRow {
  type: 'HIRED' | 'PARCEL' | 'OWN';
  vendor: string;
  count: number;
  ledger_sum: number;
  billed_sum: number;
  diff: number;
  unconfirmed: number;
}

export interface FreightSummaryTotal {
  count: number;
  ledger_sum: number;
  billed_sum: number;
  diff: number;
  unconfirmed: number;
}

export interface FreightSummaryResult {
  rows: FreightSummaryRow[];
  total: FreightSummaryTotal;
}

const TYPE_ORDER: Record<'HIRED' | 'PARCEL' | 'OWN', number> = {
  HIRED: 0,
  PARCEL: 1,
  OWN: 2,
};

function resolveVendor(type: 'OWN' | 'HIRED' | 'PARCEL', vendorName?: string | null): string {
  if (type === 'OWN') {
    return '자차';
  }
  const trimmed = (vendorName ?? '').trim();
  if (type === 'HIRED') {
    return trimmed.length > 0 ? trimmed : '(업체 없음)';
  }
  return trimmed.length > 0 ? trimmed : '(택배사 없음)';
}

function assertSafeSum(n: number): void {
  if (!Number.isSafeInteger(n)) {
    const err: any = new Error('운임 합계가 정수 한도를 초과했습니다.');
    err.status = 500;
    err.code = 'SUM_OVERFLOW';
    throw err;
  }
}

export function summarizeFreight(costs: FreightCostLike[]): FreightSummaryResult {
  const groups = new Map<string, FreightSummaryRow>();

  for (const c of costs) {
    const vendor = resolveVendor(c.type, c.vendor_name);
    const key = `${c.type}:${vendor}`;

    let row = groups.get(key);
    if (!row) {
      row = {
        type: c.type,
        vendor,
        count: 0,
        ledger_sum: 0,
        billed_sum: 0,
        diff: 0,
        unconfirmed: 0,
      };
      groups.set(key, row);
    }

    row.count += 1;

    const hasLedger = typeof c.amount === 'number' && Number.isSafeInteger(c.amount);
    const hasBilled = typeof c.billed_amount === 'number' && Number.isSafeInteger(c.billed_amount);

    if (hasLedger) {
      row.ledger_sum += c.amount as number;
    }
    if (hasBilled) {
      row.billed_sum += c.billed_amount as number;
    }
    if (hasLedger && hasBilled) {
      row.diff += (c.billed_amount as number) - (c.amount as number);
    }
    if (c.confirmed !== true) {
      row.unconfirmed += 1;
    }

    assertSafeSum(row.ledger_sum);
    assertSafeSum(row.billed_sum);
    assertSafeSum(row.diff);
  }

  const rows = Array.from(groups.values()).sort((a, b) => {
    const orderDiff = TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
    if (orderDiff !== 0) return orderDiff;
    if (a.vendor < b.vendor) return -1;
    if (a.vendor > b.vendor) return 1;
    return 0;
  });

  const total: FreightSummaryTotal = {
    count: 0,
    ledger_sum: 0,
    billed_sum: 0,
    diff: 0,
    unconfirmed: 0,
  };

  for (const r of rows) {
    total.count += r.count;
    total.ledger_sum += r.ledger_sum;
    total.billed_sum += r.billed_sum;
    total.diff += r.diff;
    total.unconfirmed += r.unconfirmed;

    assertSafeSum(total.ledger_sum);
    assertSafeSum(total.billed_sum);
    assertSafeSum(total.diff);
  }

  return { rows, total };
}
