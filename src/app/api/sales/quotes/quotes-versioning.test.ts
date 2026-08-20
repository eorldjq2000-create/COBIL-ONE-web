import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST as createQuote, GET as getQuotes } from './route';
import { POST as reviseQuote } from './[id]/revise/route';
import { POST as lockQuote } from './[id]/lock/route';
import { POST as convertToContract } from './convert-to-contract/route';
import { NextRequest } from 'next/server';

const mockDbStore: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((docId?: string) => {
        const id = docId || 'mock-doc-id';
        return {
          id,
          get: vi.fn(async () => ({
            exists: !!mockDbStore[id],
            data: () => mockDbStore[id],
          })),
          set: vi.fn(async (data: any, options?: any) => {
            if (options?.merge && mockDbStore[id]) {
              mockDbStore[id] = { ...mockDbStore[id], ...data };
            } else {
              mockDbStore[id] = data;
            }
            return Promise.resolve();
          }),
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => {
              const subDocId = subId || 'mock-sub-id';
              return {
                id: subDocId,
                get: vi.fn(async () => ({
                  exists: !!mockDbStore[subDocId],
                  data: () => mockDbStore[subDocId],
                })),
                set: vi.fn(async (data: any, options?: any) => {
                  if (options?.merge && mockDbStore[subDocId]) {
                    mockDbStore[subDocId] = { ...mockDbStore[subDocId], ...data };
                  } else {
                    mockDbStore[subDocId] = data;
                  }
                }),
              };
            }),
            orderBy: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn(async () => ({
                  docs: Object.keys(mockDbStore).map((k) => ({
                    id: k,
                    data: () => mockDbStore[k],
                  })),
                })),
              })),
            })),
          })),
        };
      }),
    })),
  })),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({
    userData: {
      company_code: 'COMP-TEST',
      uid: 'user-sales-1',
      user_name: '홍영업',
      role: 'staff',
    },
  })),
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async ({ prefix }) => `${prefix}-20260820-001`),
}));

describe('Epic 1: Sales Quotes Versioning & Contract Conversion', () => {
  beforeEach(() => {
    for (const k of Object.keys(mockDbStore)) {
      delete mockDbStore[k];
    }
  });

  it('1. 신규 견적서 생성 시 version: 1 및 만료일(expires_at)이 올바르게 초기화되어야 한다', async () => {
    const req = new NextRequest('http://localhost/api/sales/quotes', {
      method: 'POST',
      body: JSON.stringify({
        customer_id: 'CUST-001',
        customer_name: '테스트고객사',
        items: [{ matCode: 'ITEM-A', itemName: '테스트품목A', qty: 10, unitPrice: 1000 }],
        expires_in_days: 14,
      }),
    });

    const res = await createQuote(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.quote.version).toBe(1);
    expect(data.quote.status).toBe('DRAFT');
    expect(data.quote.total_amount).toBe(11000); // 10000 + 10% VAT
    expect(data.quote.locked_at).toBeNull();
    expect(data.quote.expires_at).toBeDefined();
  });

  it('2. 견적서 잠금(Lock) 시 locked_at 타임스탬프와 SENT 상태가 기록되어야 한다', async () => {
    mockDbStore['QUOTE-123'] = {
      quote_number: 'QT-20260820-001',
      version: 1,
      status: 'DRAFT',
      customer_id: 'CUST-001',
      items: [{ canonicalCode: 'ITEM-A', itemName: '품목A', qty: 10, unitPrice: 1000 }],
      total_amount: 11000,
    };

    const req = new NextRequest('http://localhost/api/sales/quotes/QUOTE-123/lock', {
      method: 'POST',
      body: JSON.stringify({ status: 'SENT' }),
    });

    const res = await lockQuote(req, { params: Promise.resolve({ id: 'QUOTE-123' }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.status).toBe('SENT');
    expect(data.locked_at).toBeDefined();
    expect(mockDbStore['QUOTE-123'].locked_at).toBeDefined();
  });

  it('3. 견적서 개정(Revise) 시 이전 상태 스냅샷이 revision_history에 보존되고 version이 2로 증가해야 한다', async () => {
    mockDbStore['QUOTE-123'] = {
      quote_number: 'QT-20260820-001',
      version: 1,
      status: 'SENT',
      locked_at: '2026-08-20T00:00:00.000Z',
      items: [{ canonicalCode: 'ITEM-A', itemName: '품목A', qty: 10, unitPrice: 1000, supplyAmount: 10000, taxAmount: 1000 }],
      total_supply: 10000,
      total_tax: 1000,
      total_amount: 11000,
      revision_history: [],
    };

    const req = new NextRequest('http://localhost/api/sales/quotes/QUOTE-123/revise', {
      method: 'POST',
      body: JSON.stringify({
        reason: '단가 10% 인하 협의',
        items: [{ matCode: 'ITEM-A', itemName: '품목A', qty: 10, unitPrice: 900 }],
      }),
    });

    const res = await reviseQuote(req, { params: Promise.resolve({ id: 'QUOTE-123' }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.version).toBe(2);
    expect(data.quote.status).toBe('REVISED');
    expect(data.quote.locked_at).toBeNull(); // 개정판 생성 시 재편집 가능하도록 잠금 해제
    expect(data.quote.total_amount).toBe(9900); // 9000 + 900 VAT
    expect(data.quote.revision_history.length).toBe(1);
    expect(data.quote.revision_history[0].version).toBe(1);
    expect(data.quote.revision_history[0].reason).toBe('단가 10% 인하 협의');
  });

  it('4. 견적서 수주 승인 시 계약서 초안(Contract Draft)이 자동 연계 생성되어야 한다', async () => {
    mockDbStore['QUOTE-123'] = {
      quote_number: 'QT-20260820-001',
      version: 2,
      status: 'REVISED',
      customer_id: 'CUST-001',
      customer_name: '테스트고객사',
      items: [{ canonicalCode: 'ITEM-A', itemName: '품목A', qty: 10, unitPrice: 900, supplyAmount: 9000, taxAmount: 900 }],
      total_amount: 9900,
    };

    const req = new NextRequest('http://localhost/api/sales/quotes/convert-to-contract', {
      method: 'POST',
      body: JSON.stringify({
        quote_id: 'QUOTE-123',
        payment_terms: '납품 후 30일 이내',
      }),
    });

    const res = await convertToContract(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.contractNumber).toBe('CT-20260820-001');
    expect(data.contract.status).toBe('DRAFT');
    expect(data.contract.quote_id).toBe('QUOTE-123');
    expect(data.contract.quote_version).toBe(2);
    expect(data.contract.total_amount).toBe(9900);
    expect(mockDbStore['QUOTE-123'].status).toBe('ACCEPTED');
  });
});
