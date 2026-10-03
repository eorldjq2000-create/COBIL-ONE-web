import { createFakeDb } from './fakeDb';

export const CC = 'COMP-A';

interface SeedOptions {
  pending?: Record<string, Record<string, any>>;
  company?: Record<string, any>;
  pricing?: Record<string, any>;
  staff?: number;
  extra?: Record<string, Record<string, any>>;
}

/** 테스트 전용: 결제 개통 경로가 읽는 문서(회사·마스터·가격·직원·PendingPayment)를 한 번에 심은 가짜 DB. */
export function seedBilling({ pending = {}, company = {}, pricing = {}, staff = 0, extra = {} }: SeedOptions = {}) {
  const docs: Record<string, Record<string, any>> = {
    [`Companies/${CC}`]: { subscriptionStatus: 'ACTIVE', ...company },
    'Users/user-1': { company_code: CC, role: 'master' },
    'SystemConfig/Pricing': { seatIncludedSales: 5, seatPriceSales: 3000, priceSales: 35000, ...pricing },
    ...extra,
  };
  for (const [id, p] of Object.entries(pending)) {
    docs[`PendingPayments/${id}`] = {
      type: 'subscription', expires_at: new Date(Date.now() + 1800000), status: 'PENDING', amount: 38000,
      company_code: CC, uid: 'user-1', amount_source: 'server', selectedModules: { sales: true },
      extra_seats: { sales: 1 }, seat_unit_prices: { sales: 3000 }, pricing_version: 'v0', ...p,
    };
  }
  for (let i = 0; i < staff; i++) docs[`Users/staff-${i}`] = { company_code: CC, role: 'staff', moduleAccess: ['sales'] };
  return createFakeDb(docs);
}
