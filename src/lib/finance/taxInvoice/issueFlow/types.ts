import type { TaxInvoiceProvider, TaxInvoiceCancelProvider } from '../provider';

// firebase-admin Firestore 와 시험용 가짜 DB 를 함께 받기 위해 느슨하게 둔다
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TaxDb = any;

export type FlowProvider = TaxInvoiceProvider & Partial<TaxInvoiceCancelProvider>;
export type FlowMode = 'mock' | 'test' | 'live';

export interface FlowDeps {
  db: TaxDb;
  provider: FlowProvider;
  mode: FlowMode;
  nowMs: () => number;
  todayKst: () => string;
  serverTimestamp: () => unknown;
  loadHolidays: (years: number[]) => Promise<string[]>;
}

export interface FlowActor {
  uid: string;
  cc: string;
  userData: Record<string, unknown>;
  branchSwitch: boolean;
}

/** 멱등 문서에 저장했다가 재시도 때 그대로 돌려주는 결과 */
export interface StoredOutcome {
  ok: boolean;
  code?: string;
  detail?: Record<string, unknown>;
  body: Record<string, unknown>;
}

export function providerLabel(mode: FlowMode): 'POPBILL' | 'MOCK' {
  return mode === 'mock' ? 'MOCK' : 'POPBILL';
}

export function invoiceRefs(db: TaxDb, cc: string, invoiceId: string) {
  const companyRef = db.collection('Companies').doc(cc);
  return {
    companyRef,
    invRef: companyRef.collection('TaxInvoices').doc(invoiceId),
  };
}
