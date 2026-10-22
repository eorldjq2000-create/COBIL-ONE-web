/* eslint-disable no-restricted-syntax */
import type { ProviderFail } from './provider';

export interface JoinMemberParams {
  corpNum: string;
  corpName: string;
  ceoName: string;
  addr: string;
  bizType: string;
  bizClass: string;
  userId: string;
  password: string;
  contactName: string;
  email: string;
}

export interface TaxInvoiceMemberProvider {
  checkIsMember(corpNum: string): Promise<boolean>;
  joinMember(m: JoinMemberParams): Promise<{ ok: true } | ProviderFail>;
  getCertPopupUrl(corpNum: string, userId: string): Promise<string>;
  getCertExpireDate(corpNum: string): Promise<string | null>;
  getSsoUrl(corpNum: string, userId: string): Promise<string>;
  findLinkedUserId(corpNum: string): Promise<string | null>;
}
