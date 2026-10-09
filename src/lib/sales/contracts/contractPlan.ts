import crypto from 'crypto';
import {
  type ClientPriceDoc, type PricePeriod, ClientPriceError,
  addDays, isValidDateString, itemPriceKey, priceDocId,
} from '../clientPrice';

export interface PlanQuotationItem {
  item_id?: string; item_name?: string; spec?: string; unit_price: number; qty?: number; [k: string]: unknown;
}
export interface ItemMasterSummary {
  id: string; sku_code?: string | null; item_name?: string; spec?: string | null; [k: string]: unknown;
}
export interface PlanContractLinesInput {
  quotation_items: PlanQuotationItem[]; client_id: string; valid_from: string; valid_to: string;
  vat_included: boolean; todayKst: string; item_masters?: ItemMasterSummary[]; price_docs: ClientPriceDoc[];
  resolutions?: Record<number | string, 'SHORTEN'>; resume_previous?: boolean; contract_id?: string;
  contract_no?: string; quotation_meta?: { valid_until?: string; status?: string; sales_order_id?: string };
}
export type PlannedLineStatus = 'OK' | 'BLOCKED' | 'NEEDS_CHOICE';
export interface PlannedLine {
  line_no: number; item_id: string; sku_code?: string | null; item_name: string; spec?: string;
  quote_unit_price: number; unit_price: number; rounded: boolean; status: PlannedLineStatus;
  reason_code?: string; price_doc_id: string; price_doc_rev: number;
  overlap?: { valid_from: string; valid_to: string | null; unit_price: number; can_shorten: boolean; shorten_to: string; version: number };
  shortened_prev?: { version: number; old_valid_to: string | null; new_valid_to: string };
  new_period?: PricePeriod; resumed_period?: PricePeriod;
}
export interface PlanContractLinesResult {
  lines: PlannedLine[]; warnings: string[]; can_confirm: boolean; plan_hash: string; plan_hash_payload: string;
}

function checkPeriodOverlap(aFrom: string, aTo: string | null, bFrom: string, bTo: string | null): boolean {
  const start = aFrom > bFrom ? aFrom : bFrom;
  const end = (aTo ?? '9999-12-31') < (bTo ?? '9999-12-31') ? (aTo ?? '9999-12-31') : (bTo ?? '9999-12-31');
  return start <= end;
}
function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000);
}

export function planContractLines(input: PlanContractLinesInput): PlanContractLinesResult {
  const { quotation_items, client_id, valid_from, valid_to, vat_included, todayKst } = input;
  if (!client_id) throw new ClientPriceError('CLIENT_REQUIRED', '거래처 지정이 필요합니다.');
  if (!isValidDateString(valid_from) || !isValidDateString(valid_to)) {
    throw new ClientPriceError('INVALID_PERIOD', '시작일 또는 종료일 형식이 올바르지 않습니다.');
  }
  if (valid_from > valid_to) throw new ClientPriceError('INVALID_PERIOD', '시작일이 종료일보다 늦을 수 없습니다.');
  if (valid_from < todayKst) throw new ClientPriceError('START_IN_PAST', '시작일은 오늘 이후여야 합니다.');
  if (diffDays(valid_from, valid_to) > 3650) throw new ClientPriceError('PERIOD_TOO_LONG', '계약 기간은 3,650일을 초과할 수 없습니다.');

  const warnings: string[] = [];
  if ((input.quotation_meta?.valid_until && input.quotation_meta.valid_until < todayKst) || input.quotation_meta?.status === 'EXPIRED') {
    warnings.push('QUOTE_EXPIRED');
  }
  if (input.quotation_meta?.sales_order_id) warnings.push('ALREADY_ORDERED');

  const masters = input.item_masters ?? [];
  const lines: PlannedLine[] = [];
  const seenItems = new Set<string>();

  for (let idx = 0; idx < quotation_items.length; idx++) {
    const raw = quotation_items[idx];
    const line_no = idx + 1;
    const itemId = raw.item_id?.trim() ?? '';
    const master = masters.find(m => m.id === itemId || (m.sku_code && m.sku_code === itemId));

    let supplyPrice = raw.unit_price;
    let rounded = false;
    if (vat_included) {
      supplyPrice = Math.round((raw.unit_price * 10) / 11);
      rounded = supplyPrice * 11 !== raw.unit_price * 10;
    }

    const itemKey = master ? itemPriceKey({ id: master.id, sku_code: master.sku_code ?? undefined }) : null;
    const docId = itemKey ? priceDocId(client_id, itemKey) : '';
    const doc = input.price_docs.find(d => d.id === docId || (d.client_id === client_id && d.item_key === itemKey));
    const priceDocRev = doc?.rev ?? 0;

    const baseLine: PlannedLine = {
      line_no, item_id: itemId, sku_code: master?.sku_code ?? null,
      item_name: (raw.item_name || master?.item_name || itemId) as string,
      spec: (raw.spec || (master?.spec as string) || '') as string,
      quote_unit_price: raw.unit_price, unit_price: supplyPrice, rounded,
      status: 'OK', price_doc_id: docId, price_doc_rev: priceDocRev,
    };

    if (!itemId || itemId.startsWith('item_') || !master) {
      baseLine.status = 'BLOCKED'; baseLine.reason_code = 'ITEM_NOT_REGISTERED';
      lines.push(baseLine); continue;
    }
    if (seenItems.has(itemId)) {
      baseLine.status = 'BLOCKED'; baseLine.reason_code = 'DUPLICATE_ITEM';
      lines.push(baseLine); continue;
    }
    seenItems.add(itemId);
    if (!Number.isFinite(raw.unit_price) || raw.unit_price <= 0) {
      baseLine.status = 'BLOCKED'; baseLine.reason_code = 'NON_POSITIVE_PRICE';
      lines.push(baseLine); continue;
    }
    if (supplyPrice < 1 || supplyPrice > 1_000_000_000) {
      baseLine.status = 'BLOCKED'; baseLine.reason_code = 'PRICE_OUT_OF_RANGE';
      lines.push(baseLine); continue;
    }

    const periods = doc?.periods ?? [];
    const overlaps = periods.filter(p => checkPeriodOverlap(valid_from, valid_to, p.valid_from, p.valid_to));
    let allocatedRev = priceDocRev;
    let chosenShorten = false;

    if (overlaps.length > 1) {
      baseLine.status = 'BLOCKED'; baseLine.reason_code = 'OVERLAP_MULTI';
    } else if (overlaps.length === 1) {
      const p = overlaps[0];
      if (p.contract_id) {
        baseLine.status = 'BLOCKED'; baseLine.reason_code = 'OVERLAP_CONTRACT';
      } else if (p.valid_from >= valid_from) {
        baseLine.status = 'BLOCKED'; baseLine.reason_code = 'OVERLAP_NOT_BEFORE';
      } else {
        const shortenTo = addDays(valid_from, -1);
        if (shortenTo < todayKst) {
          baseLine.status = 'BLOCKED'; baseLine.reason_code = 'OVERLAP_STARTED_SAME_DAY';
        } else {
          baseLine.overlap = {
            valid_from: p.valid_from, valid_to: p.valid_to, unit_price: p.unit_price,
            can_shorten: true, shorten_to: shortenTo, version: p.version,
          };
          const userChoice = input.resolutions?.[line_no] || input.resolutions?.[String(line_no)];
          if (userChoice === 'SHORTEN') {
            chosenShorten = true; allocatedRev += 1;
            baseLine.shortened_prev = { version: allocatedRev, old_valid_to: p.valid_to, new_valid_to: shortenTo };
          } else {
            baseLine.status = 'NEEDS_CHOICE'; baseLine.reason_code = 'OVERLAP_SHORTENABLE';
          }
        }
      }
    }

    if (baseLine.status === 'OK') {
      const pruneable = periods.filter(p => p.valid_to !== null && p.valid_to < todayKst).length;
      const willAddCount = 1 + (chosenShorten && input.resume_previous ? 1 : 0);
      if (periods.length + willAddCount - pruneable > 20) {
        baseLine.status = 'BLOCKED'; baseLine.reason_code = 'PERIODS_LIMIT';
      } else {
        allocatedRev += 1;
        baseLine.new_period = {
          version: allocatedRev, unit_price: supplyPrice, valid_from, valid_to,
          contract_id: input.contract_id, contract_no: input.contract_no,
          note: input.contract_no ? `계약 ${input.contract_no}` : '계약 단가',
        };
        if (chosenShorten && input.resume_previous && baseLine.overlap) {
          const prev = baseLine.overlap;
          if (prev.valid_to === null || prev.valid_to > valid_to) {
            allocatedRev += 1;
            baseLine.resumed_period = {
              version: allocatedRev, unit_price: prev.unit_price, valid_from: addDays(valid_to, 1),
              valid_to: prev.valid_to, resumed_by_contract: input.contract_id ?? 'PENDING',
              note: input.contract_no ? `계약 ${input.contract_no} 종료 후 복구` : '계약 종료 후 이전 단가 복구',
            };
          }
        }
      }
    }
    lines.push(baseLine);
  }

  const can_confirm = lines.length > 0 && lines.every(l => l.status === 'OK');
  const plan_hash_payload = JSON.stringify({
    client_id, valid_from, valid_to, vat_included, resume_previous: Boolean(input.resume_previous),
    lines: lines.map(l => ({
      line_no: l.line_no, item_id: l.item_id, quote_unit_price: l.quote_unit_price, unit_price: l.unit_price,
      status: l.status, reason_code: l.reason_code ?? null, price_doc_id: l.price_doc_id,
      price_doc_rev: l.price_doc_rev, shortened_prev: l.shortened_prev ?? null,
    })),
  });
  const plan_hash = crypto.createHash('sha256').update(plan_hash_payload).digest('hex');

  return { lines, warnings, can_confirm, plan_hash, plan_hash_payload };
}
