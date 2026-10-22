// 팝빌 어댑터 구현체
import type { ProviderInvoice } from './providerInvoice';
import type { MgtKeyType } from './schema';
import {
  type TaxInvoiceProvider,
  type TaxInvoiceCancelProvider,
  type IssueResult,
  type CancelResult,
  type GetInfoResult,
  ProviderNotImplemented,
  isCorpNum,
  isMgtKey,
  isMemo,
  failOf,
  invalidInput,
} from './provider';
import type { TaxInvoiceMemberProvider, JoinMemberParams } from './member.types';
import type { PopbillTransport, PopbillFetch } from './popbillTransport';
import { createPopbillTransport } from './popbillTransport';
import {
  buildIssueRequest,
  buildCancelIssueRequest,
  buildInfoRequest,
  mapIssueOk,
  mapCancelOk,
  mapInfoOk,
  mapVendor,
} from './popbillProvider.map';

export type FullPopbillProvider = TaxInvoiceProvider & TaxInvoiceCancelProvider & TaxInvoiceMemberProvider;

export function createPopbillProvider(deps: { transport: PopbillTransport }): FullPopbillProvider {
  const { transport } = deps;

  return {
    id: 'popbill',

    async registIssue(corpNum: string, mgtKey: string, inv: ProviderInvoice): Promise<IssueResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');
      if (!inv || inv.chargeDirection !== 'SELL' || inv.issueType !== '정발행') return invalidInput('invoice');
      if (inv.invoicerCorpNum !== corpNum) return failOf('CORPNUM_MISMATCH', false, '사업자번호가 서로 다릅니다');

      const req = buildIssueRequest(mgtKey, inv);
      if ('code' in req) return req;

      const res = await transport.call({
        corpNum,
        kind: 'write',
        method: req.method,
        override: req.override,
        path: req.path,
        body: req.body,
        timeoutMs: 15000,
      });

      if (res.kind === 'ok') return mapIssueOk(res.body);
      if (res.kind === 'vendor') return mapVendor({ code: res.code, message: res.message }, 'write') as IssueResult;
      if (res.kind === 'unreadable') return { ok: 'unknown', code: 'PROVIDER_UNKNOWN', message: '응답을 분석할 수 없습니다' };
      if (res.kind === 'fail') return res.fail;
      return res.unknown;
    },

    async cancelIssue(corpNum: string, mgtKeyType: MgtKeyType, mgtKey: string, memo: string): Promise<CancelResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (mgtKeyType !== 'SELL' && mgtKeyType !== 'BUY') return invalidInput('mgtKey');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');
      if (!isMemo(memo)) return invalidInput('memo');

      const req = buildCancelIssueRequest(mgtKeyType, mgtKey, memo);
      const res = await transport.call({
        corpNum,
        kind: 'write',
        method: req.method,
        override: req.override,
        path: req.path,
        body: req.body,
        timeoutMs: 15000,
      });

      if (res.kind === 'ok') return mapCancelOk(res.body);
      if (res.kind === 'vendor') return mapVendor({ code: res.code, message: res.message }, 'write') as CancelResult;
      if (res.kind === 'unreadable') return { ok: 'unknown', code: 'PROVIDER_UNKNOWN', message: '응답을 분석할 수 없습니다' };
      if (res.kind === 'fail') return res.fail;
      return res.unknown;
    },

    async getInfo(corpNum: string, mgtKeyType: MgtKeyType, mgtKey: string): Promise<GetInfoResult> {
      if (!isCorpNum(corpNum)) return invalidInput('corpNum');
      if (mgtKeyType !== 'SELL' && mgtKeyType !== 'BUY') return invalidInput('mgtKey');
      if (!isMgtKey(mgtKey)) return invalidInput('mgtKey');

      const req = buildInfoRequest(mgtKeyType, mgtKey);
      const res = await transport.call({
        corpNum,
        kind: 'read',
        method: req.method,
        override: req.override,
        path: req.path,
        body: req.body,
        timeoutMs: 10000,
      });

      if (res.kind === 'ok') return mapInfoOk(res.body);
      if (res.kind === 'vendor') {
        const mapped = mapVendor({ code: res.code, message: res.message }, 'read-info');
        if ('notFound' in mapped && mapped.notFound) return { ok: true, notFound: true };
        return mapped as GetInfoResult;
      }
      if (res.kind === 'unreadable') return failOf('PROVIDER_UNKNOWN', true, '응답을 분석할 수 없습니다');
      if (res.kind === 'fail') return res.fail;
      return failOf('BAD_RESPONSE', true, '응답을 분석할 수 없습니다');
    },

    async registRequest(): Promise<IssueResult> {
      throw new ProviderNotImplemented('registRequest');
    },

    async cancelRequest(): Promise<CancelResult> {
      throw new ProviderNotImplemented('cancelRequest');
    },

    async checkIsMember(): Promise<boolean> {
      throw new ProviderNotImplemented('checkIsMember');
    },

    async joinMember(_m: JoinMemberParams): Promise<{ ok: true }> {
      throw new ProviderNotImplemented('joinMember');
    },

    async getCertPopupUrl(): Promise<string> {
      throw new ProviderNotImplemented('getCertPopupUrl');
    },

    async getCertExpireDate(): Promise<string | null> {
      throw new ProviderNotImplemented('getCertExpireDate');
    },

    async getSsoUrl(): Promise<string> {
      throw new ProviderNotImplemented('getSsoUrl');
    },

    async findLinkedUserId(): Promise<string | null> {
      throw new ProviderNotImplemented('findLinkedUserId');
    },
  };
}

export function makeCreatePopbill(deps: { fetch: PopbillFetch; nowMs: () => number }) {
  return function createPopbill(args: { env: 'test' | 'live'; linkId: string; secretKey: string }): TaxInvoiceProvider {
    const transport = createPopbillTransport({
      fetch: deps.fetch,
      nowMs: deps.nowMs,
      env: args.env,
      linkId: args.linkId,
      secretKey: args.secretKey,
    });
    return createPopbillProvider({ transport });
  };
}
