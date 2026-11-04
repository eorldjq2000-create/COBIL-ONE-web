import type { BankCollectProvider, BankJobStateResult, BankRawTransaction } from './types';

export class MockBankProvider implements BankCollectProvider {
  readonly name = 'MOCK' as const;
  private registered = new Set<string>();
  private jobs = new Map<string, { params: any; created_at: number }>();
  private mockTransactions: BankRawTransaction[] = [];

  constructor(initialTransactions?: BankRawTransaction[]) {
    if (initialTransactions) {
      this.mockTransactions = initialTransactions;
    } else {
      this.mockTransactions = [
        {
          date: '2026-11-04',
          time: '09:12:00',
          summary: '운영자금 입금',
          deposit: 1500000,
          withdrawal: 0,
          balance: 10500000,
          counterparty: '(주)파트너사',
        },
        {
          date: '2026-11-04',
          time: '11:45:00',
          summary: '사무실 소모품비',
          deposit: 0,
          withdrawal: 85000,
          balance: 10415000,
          counterparty: '알파문구',
        },
      ];
    }
  }

  setMockTransactions(txs: BankRawTransaction[]): void {
    this.mockTransactions = txs;
  }

  async registerAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
  }): Promise<{ ok: boolean; message?: string }> {
    const key = `${params.corpNum}:${params.bankCode}:${params.accountNo}`;
    this.registered.add(key);
    return { ok: true, message: '모의 계좌가 등록되었습니다.' };
  }

  async closeAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
  }): Promise<{ ok: boolean; message?: string }> {
    const key = `${params.corpNum}:${params.bankCode}:${params.accountNo}`;
    this.registered.delete(key);
    return { ok: true, message: '모의 계좌가 해제되었습니다.' };
  }

  async requestJob(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
    from: string;
    to: string;
  }): Promise<{ ok: boolean; jobId?: string }> {
    const jobId = `mock-job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.jobs.set(jobId, { params, created_at: Date.now() });
    return { ok: true, jobId };
  }

  async getJobState(jobId: string): Promise<BankJobStateResult> {
    return {
      ok: true,
      jobId,
      state: 'COMPLETED',
      jobState: 3,
    };
  }

  async search(params: {
    jobId: string;
    page?: number;
    perPage?: number;
  }): Promise<{
    ok: boolean;
    transactions: BankRawTransaction[];
    total: number;
    page: number;
    perPage: number;
  }> {
    const page = params.page || 1;
    const perPage = params.perPage || 50;
    return {
      ok: true,
      transactions: this.mockTransactions,
      total: this.mockTransactions.length,
      page,
      perPage,
    };
  }

  async getFlatRateState(): Promise<{ ok: boolean; flatRateState: string }> {
    return { ok: true, flatRateState: 'ACTIVE' };
  }
}

export function createMockBankProvider(initialTxs?: BankRawTransaction[]): BankCollectProvider {
  return new MockBankProvider(initialTxs);
}
