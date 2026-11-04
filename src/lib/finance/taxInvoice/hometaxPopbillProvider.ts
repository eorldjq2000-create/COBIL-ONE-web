import type { VatItem } from '../vat/vatItemSchema';
import { failOf } from './provider';
import type {
  HometaxCertificateResult,
  HometaxCollectKind,
  HometaxCollectProvider,
  HometaxJobStateResult,
  HometaxJobStatus,
  HometaxPopUpUrlResult,
  HometaxRequestJobResult,
  HometaxSearchResult,
} from './hometaxProvider';
import {
  HOMETAX_PATHS,
  HOMETAX_VENDOR_CODES,
} from './hometaxPopbillSpec';
import type { HometaxPopbillTransport } from './hometaxPopbillTransport';

function formatPopbillDate(raw: unknown): string {
  if (typeof raw !== 'string') return '2026-01-01';
  const clean = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  return clean.slice(0, 10);
}

function mapJobState(stateCode: number | undefined): HometaxJobStatus {
  if (stateCode === 1) return 'WAITING';
  if (stateCode === 2) return 'RUNNING';
  if (stateCode === 3) return 'COMPLETED';
  return 'FAILED';
}

export function createHometaxPopbillProvider(transport: HometaxPopbillTransport): HometaxCollectProvider {
  return {
    id: 'popbill',

    async checkCertificate(corpNum: string): Promise<HometaxCertificateResult> {
      const res = await transport.call({
        corpNum,
        method: 'GET',
        path: HOMETAX_PATHS.CERTIFICATE,
      });

      if (res.kind === 'ok' && res.body) {
        return {
          ok: true,
          registered: true,
          expiration: res.body.certificateExpiration,
        };
      }

      if (res.kind === 'vendor' && res.code !== undefined) {
        const notRegCodes = HOMETAX_VENDOR_CODES.CERT_NOT_REGISTERED as readonly number[];
        if (notRegCodes.includes(res.code)) {
          return { ok: true, registered: false };
        }
      }

      return res.fail || failOf('PROVIDER_UNKNOWN', false, '인증서 확인에 실패했습니다');
    },

    async getCertificatePopUpURL(corpNum: string): Promise<HometaxPopUpUrlResult> {
      const res = await transport.call({
        corpNum,
        method: 'GET',
        path: HOMETAX_PATHS.CERTIFICATE_POPUP,
      });

      if (res.kind === 'ok' && res.body?.url) {
        return { ok: true, url: res.body.url };
      }
      return res.fail || failOf('BAD_RESPONSE', false, '팝업 URL을 발급받을 수 없습니다');
    },

    async requestJob(
      corpNum: string,
      kind: HometaxCollectKind,
      from: string,
      to: string
    ): Promise<HometaxRequestJobResult> {
      const typeParam = kind === 'SALES' ? 'SELL' : 'BUY';
      const sDate = from.replace(/-/g, '').slice(0, 8);
      const eDate = to.replace(/-/g, '').slice(0, 8);
      const path = `${HOMETAX_PATHS.REQUEST_JOB}?Type=${typeParam}&DType=W&SDate=${sDate}&EDate=${eDate}`;

      const res = await transport.call({
        corpNum,
        method: 'POST',
        path,
      });

      if (res.kind === 'ok' && (res.body?.jobID || res.body?.jobId)) {
        return { ok: true, jobId: String(res.body.jobID || res.body.jobId) };
      }
      return res.fail || failOf('PROVIDER_UNAVAILABLE', false, '수집 요청에 실패했습니다');
    },

    async getJobState(corpNum: string, jobId: string): Promise<HometaxJobStateResult> {
      const res = await transport.call({
        corpNum,
        method: 'GET',
        path: `${HOMETAX_PATHS.JOB_STATE_PREFIX}/${jobId}/State`,
      });

      if (res.kind === 'ok' && res.body) {
        const status = mapJobState(res.body.jobState);
        return {
          ok: true,
          jobId,
          status,
          errorCode: res.body.errorCode,
          errorReason: res.body.errorReason,
        };
      }
      return res.fail || failOf('BAD_RESPONSE', false, '작업 상태 조회 실패');
    },

    async search(
      corpNum: string,
      jobId: string,
      page = 1,
      perPage = 50
    ): Promise<HometaxSearchResult> {
      const path = `${HOMETAX_PATHS.JOB_STATE_PREFIX}/${jobId}?Page=${page}&PerPage=${perPage}&Order=D`;
      const res = await transport.call({
        corpNum,
        method: 'GET',
        path,
      });

      if (res.kind !== 'ok' || !res.body) {
        return res.fail || failOf('BAD_RESPONSE', false, '수집 결과 조회 실패');
      }

      const list: any[] = Array.isArray(res.body.list) ? res.body.list : [];
      const total = typeof res.body.total === 'number' ? res.body.total : list.length;
      const pageCount = typeof res.body.pageCount === 'number' ? res.body.pageCount : 1;

      const items: VatItem[] = list.map((item) => {
        const isSales = item.invoiceeCorpNum !== undefined && !item.invoicerCorpNum;
        const kind: 'SALES' | 'PURCHASE' = item.kind === 'SALES' || item.type === 'SELL' || isSales ? 'SALES' : 'PURCHASE';
        const rawBizNo = kind === 'SALES' ? item.invoiceeCorpNum : item.invoicerCorpNum;
        const bizNoClean = rawBizNo ? String(rawBizNo).replace(/\D/g, '').slice(0, 10) : '';
        const name = (kind === 'SALES' ? item.invoiceeCorpName : item.invoicerCorpName) || '상호미상';

        return {
          kind,
          doc_type: 'TAX_INVOICE',
          approval_no: item.ntsconfirmNum || item.approval_no || '',
          issue_date: formatPopbillDate(item.writeDate || item.issueDate),
          ...(bizNoClean.length === 10 ? { counterparty_biz_no: bizNoClean } : {}),
          counterparty_name: name,
          supply: Math.round(Number(item.supplyCostTotal || item.supply || 0)),
          vat: Math.round(Number(item.taxTotal || item.vat || 0)),
          source: 'POPBILL_HOMETAX',
        };
      });

      return {
        ok: true,
        jobId,
        total,
        page,
        perPage,
        pageCount,
        items,
      };
    },
  };
}
