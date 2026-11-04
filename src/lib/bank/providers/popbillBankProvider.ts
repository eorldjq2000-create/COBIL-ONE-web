import type { BankCollectProvider, BankJobStateResult, BankRawTransaction } from './types';

export interface PopbillBankProviderOptions {
  linkId: string;
  secretKey: string;
  env?: 'test' | 'live';
  fetch?: typeof fetch;
}

export class PopbillBankProvider implements BankCollectProvider {
  readonly name = 'POPBILL' as const;
  private readonly baseUrl: string;
  private readonly linkId: string;
  private readonly secretKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: PopbillBankProviderOptions) {
    this.linkId = options.linkId;
    this.secretKey = options.secretKey;
    const isLive = options.env === 'live';
    this.baseUrl = isLive ? 'https://popbill.linkhub.co.kr' : 'https://popbill-test.linkhub.co.kr';
    this.fetchFn = options.fetch || (globalThis.fetch as typeof fetch);
  }

  private async request(path: string, options: RequestInit = {}): Promise<any> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-pb-version': '1.0',
      'x-lh-id': this.linkId,
      Authorization: `Bearer ${this.secretKey}`,
      ...(options.headers as Record<string, string>),
    };

    const res = await this.fetchFn(url, { ...options, headers });
    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Invalid Popbill response: ${text.slice(0, 100)}`);
    }

    if (!res.ok) {
      const code = json.code ?? res.status;
      const message = json.message || `Popbill HTTP ${res.status}`;
      return { ok: false, code: String(code), message };
    }
    return { ok: true, data: json };
  }

  async registerAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
    password?: string;
    certPassword?: string;
    alias?: string;
  }): Promise<{ ok: boolean; message?: string; code?: string }> {
    const res = await this.request(`/EasyFinBank/RegistBankAccount?CorpNum=${params.corpNum}`, {
      method: 'POST',
      body: JSON.stringify({
        BankCode: params.bankCode,
        AccountNumber: params.accountNo,
        AccountPWD: params.password || '',
        BankID: params.alias || '',
      }),
    });
    if (!res.ok) return { ok: false, code: res.code, message: res.message };
    return { ok: true, message: '팝빌 계좌가 등록되었습니다.' };
  }

  async closeAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
  }): Promise<{ ok: boolean; message?: string; code?: string }> {
    const res = await this.request(`/EasyFinBank/CloseBankAccount?CorpNum=${params.corpNum}`, {
      method: 'POST',
      body: JSON.stringify({
        BankCode: params.bankCode,
        AccountNumber: params.accountNo,
      }),
    });
    if (!res.ok) return { ok: false, code: res.code, message: res.message };
    return { ok: true, message: '팝빌 계좌가 해제되었습니다.' };
  }

  async requestJob(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
    from: string;
    to: string;
  }): Promise<{ ok: boolean; jobId?: string; message?: string; code?: string }> {
    const res = await this.request(`/EasyFinBank/Job?CorpNum=${params.corpNum}`, {
      method: 'POST',
      body: JSON.stringify({
        BankCode: params.bankCode,
        AccountNumber: params.accountNo,
        SDate: params.from.replace(/\D/g, ''),
        EDate: params.to.replace(/\D/g, ''),
      }),
    });
    if (!res.ok) return { ok: false, code: res.code, message: res.message };
    const jobId = res.data?.jobID || res.data?.jobId || res.data;
    return { ok: true, jobId: String(jobId) };
  }

  async getJobState(jobId: string, corpNum = ''): Promise<BankJobStateResult> {
    const res = await this.request(`/EasyFinBank/Job/${jobId}/State?CorpNum=${corpNum}`, {
      method: 'GET',
    });
    if (!res.ok) {
      return { ok: false, jobId, state: 'FAILED', errorCode: res.code, errorMessage: res.message };
    }
    const stateNum = Number(res.data?.jobState ?? 3);
    const stateMap: Record<number, 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED'> = {
      1: 'QUEUED',
      2: 'RUNNING',
      3: 'COMPLETED',
      4: 'FAILED',
    };
    return {
      ok: true,
      jobId,
      state: stateMap[stateNum] || 'COMPLETED',
      jobState: stateNum,
      errorCode: res.data?.errorCode,
      errorMessage: res.data?.errorMessage,
    };
  }

  async search(params: {
    jobId: string;
    corpNum?: string;
    page?: number;
    perPage?: number;
  }): Promise<{
    ok: boolean;
    transactions: BankRawTransaction[];
    total: number;
    page: number;
    perPage: number;
    message?: string;
  }> {
    const page = params.page || 1;
    const perPage = params.perPage || 50;
    const res = await this.request(
      `/EasyFinBank/Job/${params.jobId}/Search?CorpNum=${params.corpNum || ''}&Page=${page}&PerPage=${perPage}`,
      { method: 'GET' }
    );
    if (!res.ok) {
      return { ok: false, transactions: [], total: 0, page, perPage, message: res.message };
    }
    const list = Array.isArray(res.data?.list) ? res.data.list : [];
    const transactions: BankRawTransaction[] = list.map((item: any) => ({
      date: item.trdt || item.date || '',
      time: item.trtime || item.time || '',
      summary: item.remark1 || item.summary || item.desc || '입출금 거래',
      deposit: Number(item.accIn || item.deposit || 0),
      withdrawal: Number(item.accOut || item.withdrawal || 0),
      balance: Number(item.balance || 0),
      counterparty: item.remark2 || item.counterparty || '',
      raw: item,
    }));
    return {
      ok: true,
      transactions,
      total: Number(res.data?.total || transactions.length),
      page,
      perPage,
    };
  }

  async getFlatRateState(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
  }): Promise<{ ok: boolean; flatRateState?: string; message?: string }> {
    const res = await this.request(
      `/EasyFinBank/BankAccount/${params.bankCode}/${params.accountNo}/Contract?CorpNum=${params.corpNum}`,
      { method: 'GET' }
    );
    if (!res.ok) return { ok: false, message: res.message };
    return { ok: true, flatRateState: res.data?.state || 'ACTIVE' };
  }
}
