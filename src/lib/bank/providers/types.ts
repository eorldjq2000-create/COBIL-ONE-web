export interface BankRawTransaction {
  date: string;
  time?: string;
  summary: string;
  deposit: number;
  withdrawal: number;
  balance?: number;
  counterparty?: string;
  raw?: Record<string, any>;
}

export interface BankJobStateResult {
  ok: boolean;
  jobId: string;
  state: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  jobState?: number;
  errorCode?: string;
  errorMessage?: string;
}

export interface BankCollectProvider {
  readonly name: 'POPBILL' | 'CODEF' | 'MOCK';

  registerAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
    password?: string;
    certPassword?: string;
    alias?: string;
  }): Promise<{ ok: boolean; message?: string; code?: string }>;

  closeAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
  }): Promise<{ ok: boolean; message?: string; code?: string }>;

  requestJob(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
    from: string;
    to: string;
  }): Promise<{ ok: boolean; jobId?: string; message?: string; code?: string }>;

  getJobState(jobId: string, corpNum?: string): Promise<BankJobStateResult>;

  search(params: {
    jobId: string;
    corpNum?: string;
    page?: number;
    perPage?: number;
  }): Promise<{
    ok: boolean;
    transactions: BankRawTransaction[];
    total?: number;
    page?: number;
    perPage?: number;
    message?: string;
  }>;

  getFlatRateState?(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
  }): Promise<{ ok: boolean; flatRateState?: string; message?: string }>;
}
