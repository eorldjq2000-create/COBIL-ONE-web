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

export interface HometaxMockOptions {
  certRegistered?: boolean;
  certExpiration?: string;
  popupUrl?: string;
  initialJobStatus?: HometaxJobStatus;
  stepsToComplete?: number;
  failJob?: boolean;
  failCertCheck?: boolean;
  customItems?: VatItem[];
}

interface MockJobRecord {
  jobId: string;
  kind: HometaxCollectKind;
  from: string;
  to: string;
  status: HometaxJobStatus;
  pollCount: number;
  items: VatItem[];
}

function buildDefaultItems(kind: HometaxCollectKind, from: string): VatItem[] {
  const date = from || '2026-10-01';
  if (kind === 'SALES') {
    return [
      {
        kind: 'SALES',
        doc_type: 'TAX_INVOICE',
        approval_no: `20261001-41000000-${Math.floor(10000000 + Math.random() * 90000000)}`,
        issue_date: date,
        counterparty_biz_no: '1234567890',
        counterparty_name: '모의매출처주식회사',
        supply: 1000000,
        vat: 100000,
        source: 'POPBILL_HOMETAX',
      },
    ];
  }
  return [
    {
      kind: 'PURCHASE',
      doc_type: 'TAX_INVOICE',
      approval_no: `20261001-41000000-${Math.floor(10000000 + Math.random() * 90000000)}`,
      issue_date: date,
      counterparty_biz_no: '9876543210',
      counterparty_name: '모의매입처주식회사',
      supply: 500000,
      vat: 50000,
      source: 'POPBILL_HOMETAX',
    },
  ];
}

export function createHometaxMockProvider(options: HometaxMockOptions = {}): HometaxCollectProvider {
  const certRegistered = options.certRegistered ?? true;
  const certExpiration = options.certExpiration ?? '20271231235959';
  const popupUrl = options.popupUrl ?? 'https://mock.popbill.linkhub.co.kr/HTTaxinvoice/CertificatePopup';
  const stepsToComplete = options.stepsToComplete ?? 0;
  const jobs = new Map<string, MockJobRecord>();
  let nextJobSeq = 1;

  return {
    id: 'mock',

    async checkCertificate(_corpNum: string): Promise<HometaxCertificateResult> {
      if (options.failCertCheck) {
        return failOf('PROVIDER_UNKNOWN', false, '인증서 조회 실패');
      }
      return {
        ok: true,
        registered: certRegistered,
        ...(certRegistered ? { expiration: certExpiration } : {}),
      };
    },

    async getCertificatePopUpURL(_corpNum: string): Promise<HometaxPopUpUrlResult> {
      return { ok: true, url: popupUrl };
    },

    async requestJob(
      _corpNum: string,
      kind: HometaxCollectKind,
      from: string,
      to: string
    ): Promise<HometaxRequestJobResult> {
      const jobId = `MOCK-JOB-${Date.now()}-${nextJobSeq++}`;
      const items = options.customItems ?? buildDefaultItems(kind, from);
      const initialStatus = options.failJob
        ? 'FAILED'
        : stepsToComplete > 0
          ? 'WAITING'
          : options.initialJobStatus ?? 'COMPLETED';

      jobs.set(jobId, {
        jobId,
        kind,
        from,
        to,
        status: initialStatus,
        pollCount: 0,
        items,
      });

      return { ok: true, jobId };
    },

    async getJobState(_corpNum: string, jobId: string): Promise<HometaxJobStateResult> {
      const job = jobs.get(jobId);
      if (!job) {
        return failOf('BAD_RESPONSE', false, `작업을 찾을 수 없습니다: ${jobId}`);
      }
      job.pollCount += 1;
      if (options.failJob) {
        return { ok: true, jobId, status: 'FAILED', errorCode: -1, errorReason: '모의 작업 실패' };
      }
      if (stepsToComplete > 0 && job.status !== 'COMPLETED') {
        if (job.pollCount >= stepsToComplete) {
          job.status = 'COMPLETED';
        } else {
          job.status = 'RUNNING';
        }
      }
      return { ok: true, jobId, status: job.status };
    },

    async search(
      _corpNum: string,
      jobId: string,
      page = 1,
      perPage = 50
    ): Promise<HometaxSearchResult> {
      const job = jobs.get(jobId);
      if (!job) {
        return failOf('BAD_RESPONSE', false, `작업을 찾을 수 없습니다: ${jobId}`);
      }
      const total = job.items.length;
      const start = (page - 1) * perPage;
      const end = start + perPage;
      const paged = job.items.slice(start, end);
      const pageCount = Math.max(1, Math.ceil(total / perPage));

      return {
        ok: true,
        jobId,
        total,
        page,
        perPage,
        pageCount,
        items: paged,
      };
    },
  };
}
