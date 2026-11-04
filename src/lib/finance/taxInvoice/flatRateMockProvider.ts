import type {
  FlatRateProvider,
  FlatRateResult,
  FlatRateAccountInfo,
  FlatRateState,
} from './flatRateProvider';

export class MockFlatRateProvider implements FlatRateProvider {
  readonly id = 'mock' as const;
  public hometaxActive = false;
  public registeredAccounts = new Set<string>();
  public shouldFail = false;
  public failMessage = 'MOCK_FLAT_RATE_ERROR';

  public calls: Array<{
    method: string;
    corpNum: string;
    payload?: unknown;
  }> = [];

  async applyHometaxFlatRate(corpNum: string): Promise<FlatRateResult> {
    this.calls.push({ method: 'applyHometaxFlatRate', corpNum });
    if (this.shouldFail) {
      return { ok: false, code: 'POPBILL_ERROR', message: this.failMessage };
    }
    this.hometaxActive = true;
    return { ok: true, referenceId: `htax-sub-${corpNum}` };
  }

  async cancelHometaxFlatRate(corpNum: string): Promise<FlatRateResult> {
    this.calls.push({ method: 'cancelHometaxFlatRate', corpNum });
    if (this.shouldFail) {
      return { ok: false, code: 'POPBILL_ERROR', message: this.failMessage };
    }
    this.hometaxActive = false;
    return { ok: true };
  }

  async registerBankAccount(
    corpNum: string,
    account: FlatRateAccountInfo
  ): Promise<FlatRateResult> {
    this.calls.push({ method: 'registerBankAccount', corpNum, payload: account });
    if (this.shouldFail) {
      return { ok: false, code: 'POPBILL_ERROR', message: this.failMessage };
    }
    this.registeredAccounts.add(`${account.bankCode}:${account.accountNumber}`);
    return { ok: true, referenceId: `bank-reg-${account.accountNumber.slice(-4)}` };
  }

  async closeBankAccount(
    corpNum: string,
    account: FlatRateAccountInfo
  ): Promise<FlatRateResult> {
    this.calls.push({ method: 'closeBankAccount', corpNum, payload: account });
    if (this.shouldFail) {
      return { ok: false, code: 'POPBILL_ERROR', message: this.failMessage };
    }
    this.registeredAccounts.delete(`${account.bankCode}:${account.accountNumber}`);
    return { ok: true };
  }

  async getFlatRateState(
    corpNum: string,
    serviceType: 'HTAX' | 'BANK'
  ): Promise<FlatRateState> {
    this.calls.push({ method: 'getFlatRateState', corpNum, payload: { serviceType } });
    if (serviceType === 'HTAX') {
      return {
        serviceType: 'HTAX',
        status: this.hometaxActive ? 'ACTIVE' : 'INACTIVE',
      };
    }
    return {
      serviceType: 'BANK',
      status: this.registeredAccounts.size > 0 ? 'ACTIVE' : 'INACTIVE',
      registeredCount: this.registeredAccounts.size,
    };
  }
}

export function createMockFlatRateProvider(): MockFlatRateProvider {
  return new MockFlatRateProvider();
}
