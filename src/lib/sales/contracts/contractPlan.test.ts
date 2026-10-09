import { describe, it, expect } from 'vitest';
import { planContractLines, type PlanContractLinesInput } from './contractPlan';
import { addDays, type ClientPriceDoc } from '../clientPrice';

const today = '2026-10-10';
const sampleMaster = [
  { id: 'item-1', sku_code: 'SKU1', item_name: '상품 1' },
  { id: 'item-2', sku_code: 'SKU2', item_name: '상품 2' },
];

function makeInput(overrides: Partial<PlanContractLinesInput> = {}): PlanContractLinesInput {
  return {
    quotation_items: [{ item_id: 'item-1', unit_price: 10000, item_name: '상품 1' }],
    client_id: 'client-1', valid_from: '2026-10-11', valid_to: '2026-12-31',
    vat_included: true, todayKst: today, item_masters: sampleMaster, price_docs: [],
    ...overrides,
  };
}

describe('contractPlan - planContractLines', () => {
  it('VAT conversion correctly calculates supply price and rounded flag', () => {
    const r1 = planContractLines(makeInput({ quotation_items: [{ item_id: 'item-1', unit_price: 10000 }] }));
    expect(r1.lines[0].unit_price).toBe(9091);
    expect(r1.lines[0].rounded).toBe(true);

    const r2 = planContractLines(makeInput({ vat_included: false, quotation_items: [{ item_id: 'item-1', unit_price: 9090 }] }));
    expect(r2.lines[0].unit_price).toBe(9090);
    expect(r2.lines[0].rounded).toBe(false);

    const r3 = planContractLines(makeInput({ vat_included: true, quotation_items: [{ item_id: 'item-1', unit_price: 11000 }] }));
    expect(r3.lines[0].unit_price).toBe(10000);
    expect(r3.lines[0].rounded).toBe(false);

    const r4 = planContractLines(makeInput({ vat_included: true, quotation_items: [{ item_id: 'item-1', unit_price: 1 }] }));
    expect(r4.lines[0].unit_price).toBe(1);
    expect(r4.lines[0].rounded).toBe(true);
  });

  it('validates date boundaries: today, past, 3650, 3651 days', () => {
    expect(() => planContractLines(makeInput({ valid_from: addDays(today, -1) }))).toThrowError(expect.objectContaining({ code: 'START_IN_PAST' }));
    expect(() => planContractLines(makeInput({ valid_from: '2026-10-20', valid_to: '2026-10-10' }))).toThrowError(expect.objectContaining({ code: 'INVALID_PERIOD' }));
    expect(() => planContractLines(makeInput({ client_id: '' }))).toThrowError(expect.objectContaining({ code: 'CLIENT_REQUIRED' }));

    const ok3650 = planContractLines(makeInput({ valid_from: today, valid_to: addDays(today, 3650) }));
    expect(ok3650.can_confirm).toBe(true);
    expect(() => planContractLines(makeInput({ valid_from: today, valid_to: addDays(today, 3651) }))).toThrowError(expect.objectContaining({ code: 'PERIOD_TOO_LONG' }));
  });

  it('blocks invalid items: unregistered, item_ prefix, duplicate, non-positive, out of range', () => {
    const r1 = planContractLines(makeInput({ quotation_items: [{ item_id: '', unit_price: 1000 }] }));
    expect(r1.lines[0].reason_code).toBe('ITEM_NOT_REGISTERED');

    const r2 = planContractLines(makeInput({ quotation_items: [{ item_id: 'item_auto_3', unit_price: 1000 }] }));
    expect(r2.lines[0].reason_code).toBe('ITEM_NOT_REGISTERED');

    const r3 = planContractLines(makeInput({ quotation_items: [{ item_id: 'unknown-item', unit_price: 1000 }] }));
    expect(r3.lines[0].reason_code).toBe('ITEM_NOT_REGISTERED');

    const r4 = planContractLines(makeInput({
      quotation_items: [{ item_id: 'item-1', unit_price: 1000 }, { item_id: 'item-1', unit_price: 2000 }],
    }));
    expect(r4.lines[1].reason_code).toBe('DUPLICATE_ITEM');

    const r5 = planContractLines(makeInput({ quotation_items: [{ item_id: 'item-1', unit_price: 0 }] }));
    expect(r5.lines[0].reason_code).toBe('NON_POSITIVE_PRICE');

    const r6 = planContractLines(makeInput({ quotation_items: [{ item_id: 'item-1', unit_price: -100 }] }));
    expect(r6.lines[0].reason_code).toBe('NON_POSITIVE_PRICE');

    const r7 = planContractLines(makeInput({ quotation_items: [{ item_id: 'item-1', unit_price: 1_200_000_000 }] }));
    expect(r7.lines[0].reason_code).toBe('PRICE_OUT_OF_RANGE');
  });

  it('handles overlaps correctly: multi, contract locked, not before, same day, shortenable', () => {
    const docWith2Overlaps: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 2, company_code: 'COM',
      periods: [
        { version: 1, unit_price: 8000, valid_from: '2026-10-01', valid_to: '2026-10-20' },
        { version: 2, unit_price: 8500, valid_from: '2026-10-21', valid_to: '2026-11-15' },
      ],
    };
    const rMulti = planContractLines(makeInput({ price_docs: [docWith2Overlaps] }));
    expect(rMulti.lines[0].reason_code).toBe('OVERLAP_MULTI');

    const docContractLocked: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 1, company_code: 'COM',
      periods: [{ version: 1, unit_price: 8000, valid_from: '2026-10-01', valid_to: null, contract_id: 'SC-OLD' }],
    };
    const rContract = planContractLines(makeInput({ price_docs: [docContractLocked] }));
    expect(rContract.lines[0].reason_code).toBe('OVERLAP_CONTRACT');

    const docNotBefore: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 1, company_code: 'COM',
      periods: [{ version: 1, unit_price: 8000, valid_from: '2026-10-15', valid_to: null }],
    };
    const rNotBefore = planContractLines(makeInput({ valid_from: '2026-10-11', price_docs: [docNotBefore] }));
    expect(rNotBefore.lines[0].reason_code).toBe('OVERLAP_NOT_BEFORE');

    const docRunning: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 1, company_code: 'COM',
      periods: [{ version: 1, unit_price: 8000, valid_from: '2026-10-01', valid_to: null }],
    };
    const rSameDay = planContractLines(makeInput({ valid_from: today, price_docs: [docRunning] }));
    expect(rSameDay.lines[0].reason_code).toBe('OVERLAP_STARTED_SAME_DAY');

    const rNeedsChoice = planContractLines(makeInput({ valid_from: '2026-10-12', price_docs: [docRunning] }));
    expect(rNeedsChoice.lines[0].status).toBe('NEEDS_CHOICE');
    expect(rNeedsChoice.lines[0].reason_code).toBe('OVERLAP_SHORTENABLE');
    expect(rNeedsChoice.lines[0].overlap?.shorten_to).toBe('2026-10-11');

    const rShortened = planContractLines(makeInput({
      valid_from: '2026-10-12', price_docs: [docRunning], resolutions: { 1: 'SHORTEN' },
    }));
    expect(rShortened.lines[0].status).toBe('OK');
    expect(rShortened.lines[0].shortened_prev?.new_valid_to).toBe('2026-10-11');
  });

  it('resume_previous creates resumption period and guarantees distinct versions', () => {
    const docOpen: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 10, company_code: 'COM',
      periods: [{ version: 10, unit_price: 7700, valid_from: '2026-10-01', valid_to: null }],
    };
    const resOpen = planContractLines(makeInput({
      valid_from: '2026-10-15', valid_to: '2026-12-31', price_docs: [docOpen],
      resolutions: { 1: 'SHORTEN' }, resume_previous: true, contract_id: 'SC-100', contract_no: 'SC-2026-001',
    }));
    const lineOpen = resOpen.lines[0];
    expect(lineOpen.status).toBe('OK');
    expect(lineOpen.shortened_prev?.version).toBe(11);
    expect(lineOpen.new_period?.version).toBe(12);
    expect(lineOpen.resumed_period?.version).toBe(13);
    expect(lineOpen.resumed_period?.valid_from).toBe('2027-01-01');
    expect(lineOpen.resumed_period?.valid_to).toBe(null);
    expect(lineOpen.resumed_period?.unit_price).toBe(7700);

    const docBounded: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 5, company_code: 'COM',
      periods: [{ version: 5, unit_price: 6600, valid_from: '2026-10-01', valid_to: '2027-06-30' }],
    };
    const resBounded = planContractLines(makeInput({
      valid_from: '2026-10-15', valid_to: '2026-12-31', price_docs: [docBounded],
      resolutions: { 1: 'SHORTEN' }, resume_previous: true,
    }));
    expect(resBounded.lines[0].resumed_period?.valid_to).toBe('2027-06-30');

    const docEndsBefore: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 5, company_code: 'COM',
      periods: [{ version: 5, unit_price: 6600, valid_from: '2026-10-01', valid_to: '2026-11-30' }],
    };
    const resEndsBefore = planContractLines(makeInput({
      valid_from: '2026-10-15', valid_to: '2026-12-31', price_docs: [docEndsBefore],
      resolutions: { 1: 'SHORTEN' }, resume_previous: true,
    }));
    expect(resEndsBefore.lines[0].resumed_period).toBeUndefined();
  });

  it('plan_hash is deterministic and changes when price_doc rev changes; warnings work', () => {
    const in1 = makeInput();
    const r1 = planContractLines(in1);
    const r2 = planContractLines(in1);
    expect(r1.plan_hash).toBe(r2.plan_hash);

    const doc1: ClientPriceDoc = {
      id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '상품 1',
      rev: 1, company_code: 'COM', periods: [],
    };
    const rDocRev1 = planContractLines(makeInput({ price_docs: [doc1] }));
    const doc2: ClientPriceDoc = { ...doc1, rev: 2 };
    const rDocRev2 = planContractLines(makeInput({ price_docs: [doc2] }));
    expect(rDocRev1.plan_hash).not.toBe(rDocRev2.plan_hash);

    const warnRes = planContractLines(makeInput({
      quotation_meta: { valid_until: '2026-09-01', sales_order_id: 'SO-123' },
    }));
    expect(warnRes.warnings).toContain('QUOTE_EXPIRED');
    expect(warnRes.warnings).toContain('ALREADY_ORDERED');
  });
});
