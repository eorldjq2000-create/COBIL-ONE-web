import { describe, it, expect, beforeEach } from 'vitest';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';
import { modifyInvoice } from '@/lib/finance/taxInvoice/issueFlow/modifyService';
import { TaxFlowError } from '@/lib/finance/taxInvoice/issueFlow/errors';

class MemoryDocRef {
  constructor(public path: string, private storage: Map<string, any>) {}
  get id() {
    return this.path.split('/').pop()!;
  }
  async get() {
    const data = this.storage.get(this.path);
    return {
      exists: data !== undefined,
      id: this.id,
      data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined),
    };
  }
  async set(data: any, opts?: any) {
    if (opts?.merge) {
      const cur = this.storage.get(this.path) || {};
      this.storage.set(this.path, { ...cur, ...data });
    } else {
      this.storage.set(this.path, data);
    }
  }
  async update(data: any) {
    const cur = this.storage.get(this.path);
    if (!cur) throw new Error(`Doc not found: ${this.path}`);
    this.storage.set(this.path, { ...cur, ...data });
  }
  collection(colName: string) {
    return new MemoryCollectionRef(`${this.path}/${colName}`, this.storage);
  }
}

class MemoryCollectionRef {
  constructor(public path: string, private storage: Map<string, any>) {}
  doc(id?: string) {
    const docId = id || `gen-${Math.random().toString(36).slice(2, 9)}`;
    return new MemoryDocRef(`${this.path}/${docId}`, this.storage);
  }
  where(field: string, op: string, val: any) {
    return this;
  }
  limit(n: number) {
    return this;
  }
  async get() {
    const docs: any[] = [];
    const prefix = `${this.path}/`;
    for (const [key, val] of this.storage.entries()) {
      if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) {
        docs.push({
          id: key.slice(prefix.length),
          exists: true,
          data: () => JSON.parse(JSON.stringify(val)),
        });
      }
    }
    return { docs, empty: docs.length === 0 };
  }
}

class MemoryDb {
  storage = new Map<string, any>();
  collection(path: string) {
    return new MemoryCollectionRef(path, this.storage);
  }
  doc(path: string) {
    return new MemoryDocRef(path, this.storage);
  }
  async runTransaction(cb: (tx: any) => Promise<any>) {
    const tx = {
      get: async (ref: MemoryDocRef) => ref.get(),
      set: (ref: MemoryDocRef, data: any, opts?: any) => ref.set(data, opts),
      update: (ref: MemoryDocRef, data: any) => ref.update(data),
      create: (ref: MemoryDocRef, data: any) => ref.set(data),
    };
    return cb(tx);
  }
}

describe('AUDFIXB Task 9: modifyInvoice errors and unit price 0', () => {
  let db: MemoryDb;
  const cc = 'COMP001';
  const uid = 'USER001';

  beforeEach(() => {
    db = new MemoryDb();
    db.storage.set(`Companies/${cc}`, {
      company_code: cc,
      business_number: '1432902140',
      company_name: '테스트회사',
      ceo_name: '대표자',
      email: 'test@example.com',
      ai_token_balance: 300,
      document_profile: {
        company_name: '테스트회사',
        ceo_name: '대표자',
        address: '서울시 강남구 테헤란로 123',
        biz_no: '1432902140',
        email: 'test@example.com',
      },
    });
    db.storage.set(`Companies/${cc}/TaxInvoices/inv-org`, {
      type: '매출',
      issue_type: 'NORMAL',
      issue_state: 'ISSUED',
      provider_env: 'mock',
      nts_confirm_no: '20261105-41000000-00000001',
      date: '2026-11-05',
      write_date: '2026-11-05',
      supply_amount: 100000,
      tax_amount: 10000,
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시',
      },
    });
  });

  const makeDeps = (mDb: MemoryDb) => ({
    db: mDb,
    mode: 'mock',
    todayKst: () => '2026-11-05',
    nowMs: () => Date.now(),
    serverTimestamp: () => new Date(),
    provider: {
      registIssue: async () => ({ ok: true, confirmNum: 'NTS-CONFIRM-001' }),
    },
  });

  it('1. 수정발행 사유 1은 문서 2장이므로 400토큰 필요 → 잔액 300일 때 409 INSUFFICIENT_TOKENS 던짐', async () => {
    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    try {
      await modifyInvoice(deps as any, actor as any, {
        invoiceId: 'inv-org',
        key: 'mod-key-1',
        reason: 1, // 2 documents
        input: { corrected_supply: 120000 },
      });
      expect.fail('should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TaxFlowError);
      expect(err.code).toBe('INSUFFICIENT_TOKENS');
      expect(err.status).toBe(409);
      expect(err.detail.required).toBe(400);
      expect(err.detail.balance).toBe(300);
    }
  });

  it('2. 단가 0일 때 issueInvoice는 토큰 예약 없이 무료 발행 성공', async () => {
    // 단가 0으로 설정
    db.storage.set('SystemConfig/Pricing', {
      tax_invoice_tokens_per_issue: 0,
    });
    // 잔액 0이어도 가능
    db.storage.set(`Companies/${cc}`, {
      ...db.storage.get(`Companies/${cc}`),
      ai_token_balance: 0,
    });
    db.storage.set(`Companies/${cc}/TaxInvoices/inv-new`, {
      type: '매출',
      issue_type: 'NORMAL',
      provider_env: 'mock',
      write_date: '2026-11-05',
      supply_amount: 50000,
      tax_amount: 5000,
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시',
      },
    });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    const res = await issueInvoice(deps as any, actor as any, {
      invoiceId: 'inv-new',
      key: 'issue-key-free',
      itemName: '용역비',
      buyer: null,
      confirmDuplicate: false,
    });

    expect(res).toBeDefined();
    // 잔액 그대로 0
    expect(db.storage.get(`Companies/${cc}`).ai_token_balance).toBe(0);
    // IdempotencyKeys 에 예약이 생성되지 않음
    let reservedKeys = 0;
    for (const [k] of db.storage.entries()) {
      if (k.startsWith('IdempotencyKeys/')) reservedKeys++;
    }
    expect(reservedKeys).toBe(0);
  });

  it('3. 트랜잭션 도중 토큰 부족 에러 발생 시 409 INSUFFICIENT_TOKENS 로 변환', async () => {
    // 잔액 200 (1장분)
    db.storage.set(`Companies/${cc}`, {
      ...db.storage.get(`Companies/${cc}`),
      ai_token_balance: 200,
    });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    // 트랜잭션 직전에 토큰을 모두 소진시켜 레이스 컨디션 유발
    const origRunTx = db.runTransaction.bind(db);
    db.runTransaction = async (cb: any) => {
      // 사전 검사 통과 후 트랜잭션 진입 시 잔액 0으로 감소
      db.storage.set(`Companies/${cc}`, {
        ...db.storage.get(`Companies/${cc}`),
        ai_token_balance: 0,
      });
      return origRunTx(cb);
    };

    try {
      await modifyInvoice(deps as any, actor as any, {
        invoiceId: 'inv-org',
        key: 'mod-race-1',
        reason: 2, // 1장 (200토큰)
        input: { change_supply: 10000, change_date: '2026-11-05' },
      });
      expect.fail('should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TaxFlowError);
      expect(err.code).toBe('INSUFFICIENT_TOKENS');
      expect(err.status).toBe(409);
    }
  });
});
