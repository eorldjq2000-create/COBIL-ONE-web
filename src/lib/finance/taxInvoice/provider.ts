import type { ProviderInvoice } from './providerInvoice';
import type { MgtKeyType, ReverseState } from './schema';

export type ProviderFailCode =
  | 'INVALID_INPUT'
  | 'CORPNUM_MISMATCH'
  | 'DUPLICATE_MGT_KEY'
  | 'PROVIDER_REJECTED'
  | 'PROVIDER_AUTH'
  | 'PROVIDER_RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE'
  | 'TOKEN_UNAVAILABLE'
  | 'BAD_RESPONSE'
  | 'UNKNOWN_STATE_CODE'
  | 'MOCK_REJECTED'
  | 'PROVIDER_UNKNOWN'
  | 'POINTS_INSUFFICIENT'
  | 'CERT_NOT_REGISTERED';

export interface ProviderFail {
  ok: false;
  retryable: boolean;
  code: ProviderFailCode;
  message: string;
  retryAfterSec: number | null;
  vendorCode: string | null;
}

export interface ProviderUnknown {
  ok: 'unknown';
  code: 'NETWORK_OR_TIMEOUT' | 'SERVER_ERROR' | 'BAD_RESPONSE' | 'PROVIDER_UNKNOWN';
  message: string;
}

export type IssueResult =
  | { ok: true; ntsConfirmNum: string | null }
  | ProviderFail
  | ProviderUnknown;

export type CancelResult =
  | { ok: true }
  | ProviderFail
  | ProviderUnknown;

export interface ProviderState {
  stateCode: number;
  ntsStatus: 'WAITING' | 'SENT' | 'SUCCESS' | 'FAILED' | null;
  ntsConfirmNum: string | null;
  ntsResultCode: string | null;
  reverse: ReverseState | null;
}

export type GetInfoResult =
  | { ok: true; notFound: false; state: ProviderState }
  | { ok: true; notFound: true }
  | ProviderFail;

export interface TaxInvoiceProvider {
  id: 'mock' | 'popbill';
  registIssue(corpNum: string, mgtKey: string, inv: ProviderInvoice): Promise<IssueResult>;
  registRequest(corpNum: string, mgtKey: string, inv: ProviderInvoice): Promise<IssueResult>;
  cancelRequest(corpNum: string, mgtKeyType: 'BUY', mgtKey: string, memo: string): Promise<CancelResult>;
  getInfo(corpNum: string, mgtKeyType: MgtKeyType, mgtKey: string): Promise<GetInfoResult>;
}

export interface TaxInvoiceCancelProvider {
  cancelIssue(corpNum: string, mgtKeyType: MgtKeyType, mgtKey: string, memo: string): Promise<CancelResult>;
}

export class ProviderNotImplemented extends Error {
  readonly code = 'NOT_IMPLEMENTED' as const;
  readonly method: string;

  constructor(method: string) {
    super('구현되지 않았습니다');
    this.name = 'ProviderNotImplemented';
    this.method = method;
  }
}

export function isCorpNum(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  return /^[0-9]{10}$/.test(raw);
}

export function isMgtKey(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  return /^[A-Za-z0-9-]{1,24}$/.test(raw);
}

export function isMemo(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  if (raw.length < 1 || raw.length > 100) return false;
  return !/[\u0000-\u001f\u007f]/.test(raw);
}

export function failOf(
  code: ProviderFailCode,
  retryable: boolean,
  message: string,
  extra?: { retryAfterSec?: number | null; vendorCode?: string | null }
): ProviderFail {
  return {
    ok: false,
    retryable,
    code,
    message,
    retryAfterSec: extra && extra.retryAfterSec !== undefined ? extra.retryAfterSec : null,
    vendorCode: extra && extra.vendorCode !== undefined ? extra.vendorCode : null,
  };
}

export function invalidInput(field: 'corpNum' | 'mgtKey' | 'memo' | 'invoice'): ProviderFail {
  return failOf('INVALID_INPUT', false, `입력값이 올바르지 않습니다: ${field}`);
}
