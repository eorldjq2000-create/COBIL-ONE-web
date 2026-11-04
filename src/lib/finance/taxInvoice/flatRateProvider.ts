/**
 * 팝빌 정액제 연동 공급자 추상화 인터페이스 (SPEC §3)
 * - 홈택스 정액제 신청/해지
 * - 은행 계좌 정액제 등록/해지
 * - 정액제 상태 조회
 */

export interface FlatRateResult {
  ok: boolean;
  code?: string;
  message?: string;
  referenceId?: string;
}

export interface FlatRateAccountInfo {
  bankCode: string;
  accountNumber: string;
}

export interface FlatRateState {
  serviceType: 'HTAX' | 'BANK';
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING';
  registeredCount?: number;
  expiresAt?: string | null;
}

export interface FlatRateProvider {
  id: 'mock' | 'popbill';
  applyHometaxFlatRate(corpNum: string): Promise<FlatRateResult>;
  cancelHometaxFlatRate(corpNum: string): Promise<FlatRateResult>;
  registerBankAccount(corpNum: string, account: FlatRateAccountInfo): Promise<FlatRateResult>;
  closeBankAccount(corpNum: string, account: FlatRateAccountInfo): Promise<FlatRateResult>;
  getFlatRateState(corpNum: string, serviceType: 'HTAX' | 'BANK'): Promise<FlatRateState>;
}
