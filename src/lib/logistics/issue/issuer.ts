import type { CarrierCode } from '../waybill/carriers';
import type { IssueResult } from './classifyHttp';
import { epostIssuer } from './epostIssuer';
import { goodsflowIssuer } from './goodsflowIssuer';
import { mockIssuer } from './mockIssuer';
import type { GlobalKeys, ProviderMode } from './providerMode';
import type { Recipient } from './recipient';

export type { IssueResult } from './classifyHttp';
export type { GlobalKeys, ProviderMode } from './providerMode';
export type { Recipient } from './recipient';

export interface Sender {
  name: string;
  phone: string;
  zip: string;
  address: string;
  address_detail?: string;
}

export interface ParcelSpec {
  item_name: string;
  size?: 'XS' | 'S' | 'M' | 'L' | 'XL' | string;
  weight_kg?: number;
  fare_type?: 'CREDIT' | 'COLLECT' | string;
  memo?: string;
  boxes?: number;
}

export interface CarrierContractPublic {
  carrier_code: CarrierCode;
  issuer: 'epost' | 'goodsflow';
  biz_reg_no: string;
  contract_code: string;
  customer_no?: string;
  sender: Sender;
  default_fare_type: 'CREDIT' | 'COLLECT';
}

export interface ProviderCredentialContext {
  contract: CarrierContractPublic;
  companySecret?: string;
  serviceKey: string;
  mode: ProviderMode;
  timeoutMs: number;
}

export interface IssueRequest {
  issueId: string;
  vendorOrderNo: string;
  ctx: ProviderCredentialContext;
  recipient: Recipient;
  parcel: ParcelSpec;
}

export interface WaybillIssuer {
  id: 'mock' | 'epost' | 'goodsflow';
  finalityMinutes: number;
  checkContract(
    ctx: ProviderCredentialContext,
    fetchFn?: typeof fetch
  ): Promise<{ approval: 'APPROVED' | 'PENDING' | 'REJECTED'; message?: string }>;
  issue(
    req: IssueRequest,
    nowMsOrFetchFn?: number | typeof fetch
  ): Promise<IssueResult>;
  lookup(
    vendorOrderNo: string,
    ctx: ProviderCredentialContext,
    fetchFn?: typeof fetch
  ): Promise<IssueResult | { ok: false; code: 'NOT_FOUND' | 'CANCELED' }>;
  cancel(
    issueRef: string,
    ctx: ProviderCredentialContext,
    nowMsOrFetchFn?: number | typeof fetch
  ): Promise<{ ok: true } | { ok: false; code: 'ALREADY_PICKED_UP' | string; message: string }>;
}

export function selectIssuer(
  mode: ProviderMode,
  issuer: 'epost' | 'goodsflow',
  keys?: GlobalKeys | null
): WaybillIssuer | null {
  if (mode === 'off') {
    return null;
  }
  if (mode === 'mock') {
    return mockIssuer;
  }
  if (issuer === 'epost') {
    if (keys?.epost_service_key && keys.epost_service_key.trim().length > 0) {
      return epostIssuer;
    }
    return null;
  }
  if (issuer === 'goodsflow') {
    if (keys?.goodsflow_api_key && keys.goodsflow_api_key.trim().length > 0) {
      return goodsflowIssuer;
    }
    return null;
  }
  return null;
}
