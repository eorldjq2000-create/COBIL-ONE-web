import { StrictTransaction } from '@/lib/billing/testing/strictTx';

let autoIdCounter = 0;

export function assertNoUndefined(val: any, path: string = ''): void {
  if (val === undefined) {
    throw new Error(`Cannot write undefined to Firestore (at ${path || 'root'})`);
  }
  if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
    for (const key of Object.keys(val)) assertNoUndefined(val[key], path ? `${path}.${key}` : key);
  }
}

function isIncrement(val: any): boolean {
  if (!val || typeof val !== 'object') return false;
  return val.operand !== undefined || val.type === 'increment' || val.constructor?.name === 'NumericIncrementTransform';
}

function getIncrementValue(val: any): number {
  if (typeof val.operand === 'number') return val.operand;
  if (typeof val.value === 'number') return val.value;
  return 0;
}

function isPlainObject(val: any): val is Record<string, any> {
  if (!val || typeof val !== 'object') return false;
  if (Array.isArray(val) || val instanceof Date || isIncrement(val)) return false;
  return !(val.type === 'serverTimestamp' || val.constructor?.name === 'ServerTimestampTransform');
}

function resolveLeaf(val: any, prev: any): any {
  if (isIncrement(val)) return (typeof prev === 'number' ? prev : 0) + getIncrementValue(val);
  if (val?.type === 'serverTimestamp' || val?.constructor?.name === 'ServerTimestampTransform') return new Date();
  return val;
}

function applyMerge(dest: Record<string, any>, src: Record<string, any>): Record<string, any> {
  const result = { ...dest };
  for (const [k, v] of Object.entries(src)) {
    result[k] = isPlainObject(v) ? applyMerge(isPlainObject(result[k]) ? result[k] : {}, v) : resolveLeaf(v, result[k]);
  }
  return result;
}

export class MockQuery {
  readonly isQuery = true;
  constructor(
    public readonly collectionPath: string,
    public readonly field?: string,
    public readonly op?: string,
    public readonly value?: any,
    private readonly dupDocsProvider?: () => any[]
  ) {}

  async get() { return { exists: true, docs: this.dupDocsProvider ? this.dupDocsProvider() : [] }; }
}

export class MockDocRef {
  readonly isQuery = false;
  constructor(
    public readonly path: string,
    public readonly id: string,
    private readonly store: Map<string, any>,
    private readonly dupDocsProvider?: () => any[]
  ) {}

  async get() {
    const d = this.store.get(this.path);
    return { id: this.id, exists: d !== undefined, data: () => d || {} };
  }

  collection(subCol: string) {
    const subPath = `${this.path}/${subCol}`;
    return {
      doc: (subId?: string) => {
        const id = subId || `auto_${++autoIdCounter}`;
        return new MockDocRef(`${subPath}/${id}`, id, this.store, this.dupDocsProvider);
      },
      where: (field: string, op: string, val: any) => new MockQuery(subPath, field, op, val, this.dupDocsProvider),
    };
  }
}

export interface StrictDbOptions {
  company_code?: string;
  shipment?: Record<string, any>;
  contract?: Record<string, any>;
  pricing?: Record<string, any>;
  masterApis?: Record<string, any>;
  globalApis?: Record<string, any>;
  company?: Record<string, any>;
  dupDocs?: any[];
  onTxRun?: (tx: StrictTransaction) => void;
}

export function createStrictMockDb(options: StrictDbOptions = {}) {
  const cc = options.company_code || 'COMP01';
  const store = new Map<string, any>();

  store.set(`Companies/${cc}/Shipments/ship-1`, {
    order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [], ...options.shipment,
  });
  store.set(`Companies/${cc}/CarrierContracts/CJ`, {
    active: true, approval: 'APPROVED', issuer: 'goodsflow', contract_code: 'CC1', in_flight: 0, sender: { name: '발송인' }, ...options.contract,
  });
  store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false }, ...options.pricing });
  store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true }, ...options.masterApis });
  store.set('system_config/global_apis', { goodsflow_api_key: 'test-key', parcel_mode: 'test', ...options.globalApis });
  store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...options.company });

  const dupDocsProvider = () => options.dupDocs || [];
  const makeDocRef = (path: string, id: string): MockDocRef => new MockDocRef(path, id, store, dupDocsProvider);

  return {
    store,
    collection: (col: string) => ({
      doc: (id?: string) => {
        const docId = id || `auto_${++autoIdCounter}`;
        return makeDocRef(`${col}/${docId}`, docId);
      },
      where: (field: string, op: string, val: any) => new MockQuery(col, field, op, val, dupDocsProvider),
    }),
    doc: (p: string) => makeDocRef(p, p.split('/').pop() || ''),
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const strictTx = new StrictTransaction({
        get: async (ref: MockDocRef | MockQuery) => {
          if (ref.isQuery) return { exists: true, docs: dupDocsProvider() };
          const d = store.get(ref.path);
          return { id: ref.id, exists: d !== undefined, docs: [], data: () => d || {} };
        },
        set: (ref: MockDocRef, data: any, opts?: { merge?: boolean }) => {
          assertNoUndefined(data);
          const cur = store.get(ref.path) || {};
          store.set(ref.path, opts?.merge ? applyMerge(cur, data) : applyMerge({}, data));
        },
        update: (ref: MockDocRef, data: any) => {
          assertNoUndefined(data);
          const cur = store.get(ref.path) || {};
          store.set(ref.path, applyMerge(cur, data));
        },
      });
      if (options.onTxRun) options.onTxRun(strictTx);
      return await fn(strictTx);
    },
  };
}
