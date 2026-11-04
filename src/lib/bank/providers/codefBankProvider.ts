import type { BankCollectProvider, BankJobStateResult, BankRawTransaction } from './types';
import type { CodefConfig } from '@/lib/codef/codefConfig';
import { codefRequest, rsaEncrypt } from '@/lib/codef/codefClient';
import { mapCodefBankRow } from '@/lib/codef/codefBankMapper';

export class CodefBankProvider implements BankCollectProvider {
  readonly name = 'CODEF' as const;
  private readonly config: CodefConfig;
  private readonly connectedId?: string;

  constructor(config: CodefConfig, connectedId?: string) {
    this.config = config;
    this.connectedId = connectedId;
  }

  async registerAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
    password?: string;
    certPassword?: string;
  }): Promise<{ ok: boolean; message?: string; code?: string }> {
    const encPassword = params.password && this.config.publicKey
      ? rsaEncrypt(params.password, this.config.publicKey)
      : undefined;

    const payload: Record<string, any> = {
      countryCode: 'KR',
      businessType: 'BK',
      clientType: 'B',
      organization: params.bankCode,
      loginType: '1',
      account: params.accountNo,
      password: encPassword,
      connectedId: this.connectedId,
    };

    try {
      const res = await codefRequest('/v1/kr/bank/b/account/add', payload, this.config);
      if (res.result?.code === 'CF-00000') {
        return { ok: true, message: 'CODEF 계좌가 등록되었습니다.' };
      }
      return { ok: false, code: res.result?.code, message: res.result?.message };
    } catch (err: any) {
      return { ok: false, code: err.code || 'CODEF_ERROR', message: err.message };
    }
  }

  async closeAccount(params: {
    corpNum: string;
    bankCode: string;
    accountNo: string;
  }): Promise<{ ok: boolean; message?: string; code?: string }> {
    const payload = {
      countryCode: 'KR',
      businessType: 'BK',
      clientType: 'B',
      organization: params.bankCode,
      account: params.accountNo,
      connectedId: this.connectedId,
    };
    try {
      const res = await codefRequest('/v1/kr/bank/b/account/delete', payload, this.config);
      return { ok: res.result?.code === 'CF-00000', message: res.result?.message };
    } catch (err: any) {
      return { ok: false, message: err.message };
    }
  }

  async requestJob(params: {
    bankCode: string;
    accountNo: string;
    from: string;
    to: string;
  }): Promise<{ ok: boolean; jobId?: string; message?: string; code?: string }> {
    const jobId = `codef-sync-${params.bankCode}-${params.accountNo}-${Date.now()}`;
    return { ok: true, jobId };
  }

  async getJobState(jobId: string): Promise<BankJobStateResult> {
    return { ok: true, jobId, state: 'COMPLETED', jobState: 3 };
  }

  async search(params: {
    jobId: string;
    bankCode?: string;
    accountNo?: string;
    from?: string;
    to?: string;
  }): Promise<{
    ok: boolean;
    transactions: BankRawTransaction[];
    total: number;
    page: number;
    perPage: number;
    message?: string;
  }> {
    const payload = {
      connectedId: this.connectedId,
      organization: params.bankCode,
      account: params.accountNo,
      startDate: params.from?.replace(/\D/g, '') || '',
      endDate: params.to?.replace(/\D/g, '') || '',
      orderBy: '0',
      inquiryType: '1',
    };

    try {
      const res = await codefRequest('/v1/kr/bank/b/account/transaction-list', payload, this.config);
      const list = Array.isArray(res.data?.resAccountTrHistoryList) ? res.data.resAccountTrHistoryList : [];
      const transactions: BankRawTransaction[] = list.map((item: any) => {
        const mapped = mapCodefBankRow(item);
        return {
          date: mapped['거래일시'].slice(0, 10),
          time: mapped['거래일시'].slice(11),
          summary: mapped['적요'],
          deposit: mapped['입금액'],
          withdrawal: mapped['출금액'],
          balance: mapped['잔액'],
          raw: item,
        };
      });
      return { ok: true, transactions, total: transactions.length, page: 1, perPage: transactions.length };
    } catch (err: any) {
      return { ok: false, transactions: [], total: 0, page: 1, perPage: 0, message: err.message };
    }
  }
}
