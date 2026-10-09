import { describe, it, expect } from 'vitest';
import { contractDisplayState, contractPrintModel, type ContractPrintTarget } from './contractDisplay';
import { addDays } from '../clientPrice';

describe('contractDisplay - contractDisplayState', () => {
  const base = { status: 'ACTIVE', valid_from: '2026-10-15', valid_to: '2026-12-31' };

  it('correctly maps all display states across lifecycle', () => {
    // 1. Before start -> SCHEDULED
    const rScheduled = contractDisplayState(base, '2026-10-10');
    expect(rScheduled.state).toBe('SCHEDULED');
    expect(rScheduled.days_left).toBe(82);

    // 2. Running (>30 days left) -> ACTIVE_RUNNING
    const rRunning = contractDisplayState({ ...base, valid_to: addDays('2026-10-15', 31) }, '2026-10-15');
    expect(rRunning.state).toBe('ACTIVE_RUNNING');
    expect(rRunning.days_left).toBe(31);

    // 3. Exactly 30 days left -> EXPIRING
    const r30 = contractDisplayState({ ...base, valid_to: addDays('2026-10-15', 30) }, '2026-10-15');
    expect(r30.state).toBe('EXPIRING');
    expect(r30.days_left).toBe(30);

    // 4. Same day as valid_to (0 days left) -> EXPIRING
    const rSameDay = contractDisplayState(base, '2026-12-31');
    expect(rSameDay.state).toBe('EXPIRING');
    expect(rSameDay.days_left).toBe(0);

    // 5. Expired (day after valid_to) -> EXPIRED
    const rExpired = contractDisplayState(base, '2027-01-01');
    expect(rExpired.state).toBe('EXPIRED');
    expect(rExpired.days_left).toBe(-1);

    // 6. Terminated -> TERMINATED
    const rTerminated = contractDisplayState({ ...base, status: 'TERMINATED' }, '2026-11-01');
    expect(rTerminated.state).toBe('TERMINATED');
    expect(rTerminated.days_left).toBe(0);
  });
});

describe('contractDisplay - contractPrintModel', () => {
  const sampleContract: ContractPrintTarget = {
    id: 'SC-1',
    contract_no: 'SC-2026-0001',
    quotation_no: 'QT-2026-0099',
    status: 'ACTIVE',
    valid_from: '2026-10-01',
    valid_to: '2026-12-31',
    client: {
      name: '고객사 주식회사',
      biz_no: '123-45-67890',
      ceo: '홍길동',
      address: '서울시 강남구 테헤란로 1',
    },
    seller: {
      company_name: '코빌 공급사',
      biz_no: '987-65-43210',
      ceo_name: '김대표',
      address: '서울시 서초구 서초대로 2',
      phone: '02-1234-5678',
    },
    payment_terms: '익월말 현금',
    delivery_terms: '발주 후 3일 이내',
    special_terms: '하자보증 1년',
    signed_on: '2026-10-05',
    lines: [
      { line_no: 1, item_name: '고정밀 밸브 A', spec: '15A-SUS', unit_price: 15000, quote_unit_price: 16500 },
      { line_no: 2, item_name: '특수 가스켓 B', spec: 'EPDM 2.0T', unit_price: 9091, quote_unit_price: 10000 },
      { line_no: 3, item_name: '체결 볼트 세트', spec: 'M8x25', unit_price: 500 },
    ],
  };

  it('generates complete print model with exact 100% matched lines and format', () => {
    const model = contractPrintModel(sampleContract);

    expect(model.title).toBe('단가 계약서');
    expect(model.contract_no).toBe('SC-2026-0001');
    expect(model.quotation_no).toBe('QT-2026-0099');
    expect(model.period_text).toBe('2026-10-01 ~ 2026-12-31');

    expect(model.buyer.name).toBe('고객사 주식회사');
    expect(model.seller.company_name).toBe('코빌 공급사');
    expect(model.payment_terms).toBe('익월말 현금');
    expect(model.delivery_terms).toBe('발주 후 3일 이내');
    expect(model.special_terms).toBe('하자보증 1년');

    expect(model.fixed_notice).toBe('계약 단가는 부가세 별도이며 기간 중 해당 거래처 주문에 적용된다');
    expect(model.signed_on_text).toBe('서명일: 2026-10-05');
    expect(model.terminated_notice).toBeNull();

    // Verify 100% match on lines count and prices
    expect(model.line_count).toBe(3);
    expect(model.lines.length).toBe(3);

    expect(model.lines[0]).toEqual({
      line_no: 1,
      item_name: '고정밀 밸브 A',
      spec: '15A-SUS',
      unit_price: 15000,
      unit_price_formatted: '15,000원',
      quote_unit_price: 16500,
      quote_unit_price_formatted: '16,500원',
    });

    expect(model.lines[1]).toEqual({
      line_no: 2,
      item_name: '특수 가스켓 B',
      spec: 'EPDM 2.0T',
      unit_price: 9091,
      unit_price_formatted: '9,091원',
      quote_unit_price: 10000,
      quote_unit_price_formatted: '10,000원',
    });

    expect(model.lines[2].unit_price_formatted).toBe('500원');
    expect(model.lines[2].quote_unit_price_formatted).toBeUndefined();
  });

  it('renders terminated notice when contract is terminated', () => {
    const terminatedContract: ContractPrintTarget = {
      ...sampleContract,
      status: 'TERMINATED',
      terminated_on: '2026-11-20',
    };
    const model = contractPrintModel(terminatedContract);
    expect(model.terminated_notice).toBe('해지일 2026-11-20');

    const terminatedWithoutDate: ContractPrintTarget = {
      ...sampleContract,
      status: 'TERMINATED',
      terminated_on: null,
    };
    const model2 = contractPrintModel(terminatedWithoutDate);
    expect(model2.terminated_notice).toBe('해지됨');
  });
});
