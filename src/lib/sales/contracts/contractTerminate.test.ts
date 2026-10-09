import { describe, it, expect } from 'vitest';
import { planTermination, type TerminateContractTarget } from './contractTerminate';
import type { ClientPriceDoc } from '../clientPrice';

const today = '2026-10-15';

function makeContract(overrides: Partial<TerminateContractTarget> = {}): TerminateContractTarget {
  return {
    id: 'SC-001',
    contract_no: 'SC-2026-001',
    status: 'ACTIVE',
    valid_from: '2026-10-01',
    valid_to: '2026-12-31',
    lines: [
      { line_no: 1, price_doc_id: 'client-1|M%3ASKU1', price_version: 10 },
      { line_no: 2, price_doc_id: 'client-1|M%3ASKU2', price_version: 20 },
    ],
    ...overrides,
  };
}

describe('contractTerminate - planTermination', () => {
  it('validates contract status, termination date format, and bounds', () => {
    const cTerminated = makeContract({ status: 'TERMINATED' });
    expect(() => planTermination(cTerminated, [], today)).toThrowError(expect.objectContaining({ code: 'NOT_ACTIVE' }));

    const cActive = makeContract();
    expect(() => planTermination(cActive, [], today, '2026-10-10')).toThrowError(expect.objectContaining({ code: 'TERMINATE_IN_PAST' }));
    expect(() => planTermination(cActive, [], today, '2026-12-31')).toThrowError(expect.objectContaining({ code: 'TERMINATE_AFTER_END' }));
    expect(() => planTermination(cActive, [], today, '2027-01-05')).toThrowError(expect.objectContaining({ code: 'TERMINATE_AFTER_END' }));
    expect(() => planTermination(cActive, [], today, 'not-a-date')).toThrowError(expect.objectContaining({ code: 'INVALID_PERIOD' }));
  });

  it('correctly handles SHORTEN, DELETE, ALREADY_ENDED, and MISSING actions', () => {
    const priceDocs: ClientPriceDoc[] = [
      {
        id: 'client-1|M%3ASKU1', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU1', item_name: '품목1',
        rev: 5, company_code: 'COM',
        periods: [
          { version: 10, unit_price: 9000, valid_from: '2026-10-01', valid_to: '2026-12-31', contract_id: 'SC-001' },
          { version: 11, unit_price: 8000, valid_from: '2027-01-01', valid_to: null, resumed_by_contract: 'SC-001' },
        ],
      },
      {
        id: 'client-1|M%3ASKU2', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU2', item_name: '품목2',
        rev: 2, company_code: 'COM',
        periods: [
          { version: 20, unit_price: 5000, valid_from: '2026-11-01', valid_to: '2026-12-31', contract_id: 'SC-001' },
        ],
      },
      {
        id: 'client-1|M%3ASKU3', client_id: 'client-1', client_name: 'C1', item_key: 'M:SKU3', item_name: '품목3',
        rev: 1, company_code: 'COM',
        periods: [
          { version: 30, unit_price: 4000, valid_from: '2026-10-01', valid_to: '2026-10-10', contract_id: 'SC-001' },
        ],
      },
    ];

    const contractWith3 = makeContract({
      lines: [
        { line_no: 1, price_doc_id: 'client-1|M%3ASKU1', price_version: 10 },
        { line_no: 2, price_doc_id: 'client-1|M%3ASKU2', price_version: 20 },
        { line_no: 3, price_doc_id: 'client-1|M%3ASKU3', price_version: 30 },
        { line_no: 4, price_doc_id: 'client-1|M%3ASKU4', price_version: 40 },
      ],
    });

    const res = planTermination(contractWith3, priceDocs, today, '2026-10-20');

    expect(res.contract_id).toBe('SC-001');
    expect(res.terminated_on).toBe('2026-10-20');

    // Line 1: Running period -> SHORTEN to 2026-10-20, resumed period pulled forward to 2026-10-21
    const l1 = res.line_plans.find(p => p.line_no === 1)!;
    expect(l1.action).toBe('SHORTEN');
    expect(l1.shortened_to).toBe('2026-10-20');
    expect(l1.resumed_period_adjusted?.new_valid_from).toBe('2026-10-21');

    // Line 2: Future start (2026-11-01 > 2026-10-20) -> DELETE
    const l2 = res.line_plans.find(p => p.line_no === 2)!;
    expect(l2.action).toBe('DELETE');

    // Line 3: Ended in past (2026-10-10 <= 2026-10-20) -> ALREADY_ENDED
    const l3 = res.line_plans.find(p => p.line_no === 3)!;
    expect(l3.action).toBe('ALREADY_ENDED');

    // Line 4: Missing doc -> MISSING
    const l4 = res.line_plans.find(p => p.line_no === 4)!;
    expect(l4.action).toBe('MISSING');

    // Verify updated docs
    const updatedDoc1 = res.updated_price_docs.find(d => d.id === 'client-1|M%3ASKU1')!;
    expect(updatedDoc1.rev).toBe(6);
    expect(updatedDoc1.periods.find(p => p.version === 10)?.valid_to).toBe('2026-10-20');
    expect(updatedDoc1.periods.find(p => p.version === 11)?.valid_from).toBe('2026-10-21');

    const updatedDoc2 = res.updated_price_docs.find(d => d.id === 'client-1|M%3ASKU2')!;
    expect(updatedDoc2.periods.some(p => p.version === 20)).toBe(false);
  });
});
