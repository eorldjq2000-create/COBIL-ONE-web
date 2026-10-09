import crypto from 'crypto';
import type {
  IssueRequest,
  IssueResult,
  ProviderCredentialContext,
  WaybillIssuer,
} from './issuer';

interface MockRecord {
  trackingNumber: string;
  issueRef: string;
  issuedAtMs: number;
  issueId: string;
  vendorOrderNo: string;
  canceled: boolean;
  isLate?: boolean;
  lookupAttempts: number;
}

const storeByVendorOrderNo = new Map<string, MockRecord>();
const storeByIssueRef = new Map<string, MockRecord>();

export function generateMockTrackingNumber(issueId: string): string {
  const hash = crypto.createHash('sha256').update(issueId).digest('hex');
  let digits = hash.replace(/\D/g, '');
  if (digits.length < 10) {
    for (const ch of hash) {
      digits += String(parseInt(ch, 16) % 10);
      if (digits.length >= 10) break;
    }
  }
  return 'MOCK' + digits.slice(0, 10);
}

export function resetMockStorage(): void {
  storeByVendorOrderNo.clear();
  storeByIssueRef.clear();
}

export interface MockIssuerType extends WaybillIssuer {
  reset: () => void;
}

export const mockIssuer: MockIssuerType = {
  id: 'mock',
  finalityMinutes: 120,

  reset(): void {
    resetMockStorage();
  },

  async checkContract(
    ctx: ProviderCredentialContext
  ): Promise<{ approval: 'APPROVED' | 'PENDING' | 'REJECTED'; message?: string }> {
    const code = (ctx.contract?.contract_code || '').toUpperCase();
    if (code.startsWith('MOCK-REJ')) {
      return { approval: 'REJECTED', message: '반려된 모의 계약' };
    }
    return { approval: 'APPROVED', message: '승인된 모의 계약' };
  },

  async issue(req: IssueRequest, nowMsOrFetchFn?: number | typeof fetch): Promise<IssueResult> {
    const code = (req.ctx?.contract?.contract_code || '').toUpperCase();
    const currentMs = typeof nowMsOrFetchFn === 'number'
      ? nowMsOrFetchFn
      : ((req as { nowMs?: number }).nowMs ?? 0);
    const issueRef = 'REF_' + req.issueId;

    if (code.startsWith('MOCK-REJ')) {
      return { ok: false, retryable: false, code: 'CONTRACT_REJECTED', message: '계약이 반려 상태입니다.' };
    }
    if (code.startsWith('MOCK-FAIL')) {
      return { ok: false, retryable: false, code: 'VENDOR_REJECTED', message: '모의 발행이 거부되었습니다.' };
    }
    if (code.startsWith('MOCK-BADBODY')) {
      return { ok: 'unknown', code: 'BAD_BODY', message: '200 OK 깨진 본문' };
    }
    if (code.startsWith('MOCK-5XX')) {
      return { ok: 'unknown', code: 'HTTP_500', message: '업체 서버 500 오류' };
    }
    if (code.startsWith('MOCK-429')) {
      return { ok: false, retryable: true, code: 'RATE_LIMITED', message: '업체 429 요청 한도 초과' };
    }
    if (code.startsWith('MOCK-RESET')) {
      return { ok: 'unknown', code: 'CONNECTION_RESET', message: '전송 뒤 연결 종료(RESET)' };
    }

    let trackingNumber = generateMockTrackingNumber(req.issueId);
    if (code.startsWith('MOCK-DUP')) {
      trackingNumber = 'MOCK8888888888';
    } else if (code.startsWith('MOCK-LONG')) {
      trackingNumber = 'MOCK12345678901234567'; // 21자리
    }

    const record: MockRecord = {
      trackingNumber,
      issueRef,
      issuedAtMs: currentMs,
      issueId: req.issueId,
      vendorOrderNo: req.vendorOrderNo,
      canceled: false,
      isLate: code.startsWith('MOCK-LATE'),
      lookupAttempts: 0,
    };

    storeByVendorOrderNo.set(req.vendorOrderNo, record);
    storeByIssueRef.set(issueRef, record);

    if (code.startsWith('MOCK-TIMEOUT') || code.startsWith('MOCK-LATE')) {
      return { ok: 'unknown', code: 'TIMEOUT', message: '모의 타임아웃 발생' };
    }

    return { ok: true, trackingNumber, issueRef };
  },

  async lookup(
    vendorOrderNo: string,
    _ctx: ProviderCredentialContext
  ): Promise<IssueResult | { ok: false; code: 'NOT_FOUND' | 'CANCELED' }> {
    const record = storeByVendorOrderNo.get(vendorOrderNo);
    if (!record) {
      return { ok: false, code: 'NOT_FOUND' };
    }
    if (record.canceled) {
      return { ok: false, code: 'CANCELED' };
    }

    if (record.isLate) {
      record.lookupAttempts += 1;
      if (record.lookupAttempts === 1) {
        return { ok: false, code: 'NOT_FOUND' };
      }
    }

    return { ok: true, trackingNumber: record.trackingNumber, issueRef: record.issueRef };
  },

  async cancel(
    issueRef: string,
    ctx: ProviderCredentialContext,
    nowMsOrFetchFn?: number | typeof fetch
  ): Promise<{ ok: true } | { ok: false; code: 'ALREADY_PICKED_UP' | string; message: string }> {
    const record = storeByIssueRef.get(issueRef) || storeByVendorOrderNo.get(issueRef);
    if (!record) {
      return { ok: false, code: 'NOT_FOUND', message: '취소할 발행 건을 찾을 수 없습니다.' };
    }

    const currentMs = typeof nowMsOrFetchFn === 'number'
      ? nowMsOrFetchFn
      : ((ctx as { nowMs?: number }).nowMs ?? (record.issuedAtMs + 1000));

    if (currentMs - record.issuedAtMs > 600_000) {
      return { ok: false, code: 'ALREADY_PICKED_UP', message: '발행 후 10분이 지나 집하 완료되었습니다.' };
    }

    record.canceled = true;
    return { ok: true };
  },
};
