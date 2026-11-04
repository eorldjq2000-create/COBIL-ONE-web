import type { ProviderFail } from './provider';
import type { VatItem } from '../vat/vatItemSchema';

export type HometaxCollectKind = 'SALES' | 'PURCHASE';
export type HometaxJobStatus = 'WAITING' | 'RUNNING' | 'COMPLETED' | 'FAILED';

export type HometaxCertificateResult =
  | { ok: true; registered: boolean; expiration?: string }
  | ProviderFail;

export type HometaxPopUpUrlResult =
  | { ok: true; url: string }
  | ProviderFail;

export type HometaxRequestJobResult =
  | { ok: true; jobId: string }
  | ProviderFail;

export type HometaxJobStateResult =
  | {
      ok: true;
      jobId: string;
      status: HometaxJobStatus;
      errorCode?: number;
      errorReason?: string;
    }
  | ProviderFail;

export type HometaxSearchResult =
  | {
      ok: true;
      jobId: string;
      total: number;
      page: number;
      perPage: number;
      pageCount: number;
      items: VatItem[];
    }
  | ProviderFail;

export interface HometaxCollectProvider {
  readonly id: 'mock' | 'popbill';
  checkCertificate(corpNum: string): Promise<HometaxCertificateResult>;
  getCertificatePopUpURL(corpNum: string): Promise<HometaxPopUpUrlResult>;
  requestJob(
    corpNum: string,
    kind: HometaxCollectKind,
    from: string,
    to: string
  ): Promise<HometaxRequestJobResult>;
  getJobState(corpNum: string, jobId: string): Promise<HometaxJobStateResult>;
  search(
    corpNum: string,
    jobId: string,
    page?: number,
    perPage?: number
  ): Promise<HometaxSearchResult>;
}
