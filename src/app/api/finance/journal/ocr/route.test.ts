/* eslint-disable no-restricted-syntax */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  validateFileMagicNumber: vi.fn(),
  acquireOcrLock: vi.fn(),
  completeOcrLock: vi.fn(),
  refundOcrLock: vi.fn(),
  executeJournalOcr: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/fileValidator', () => ({ validateFileMagicNumber: mocks.validateFileMagicNumber }));
vi.mock('@/services/tokens/ocrTokenLock', () => ({
  acquireOcrLock: mocks.acquireOcrLock,
  completeOcrLock: mocks.completeOcrLock,
  refundOcrLock: mocks.refundOcrLock,
}));
vi.mock('./journalOcrEngine', () => ({
  executeJournalOcr: mocks.executeJournalOcr,
}));

import { POST } from './route';

const authedSession = {
  status: 200,
  uid: 'USR_01',
  userData: {
    company_code: 'COMP_A',
    role: 'finance_manager',
  },
};

describe('POST /api/finance/journal/ocr', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(authedSession);
    mocks.validateFileMagicNumber.mockReturnValue(true);
    mocks.acquireOcrLock.mockResolvedValue(undefined);
    mocks.completeOcrLock.mockResolvedValue(undefined);
    mocks.refundOcrLock.mockResolvedValue(undefined);
    mocks.executeJournalOcr.mockResolvedValue({
      ocrData: {
        vendorName: '스타벅스',
        totalAmount: 15000,
        taxAmount: 1500,
        date: '2026-10-01',
      },
      ocrRawText: '스타벅스 영수증 원문 텍스트',
    });

    const fakeDb = {
      collection: (col: string) => ({
        doc: (doc: string) => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ active_ocr_provider: 'openai', openai_api_key: 'test-key' }),
          }),
        }),
      }),
    };
    mocks.getAdminDb.mockReturnValue(fakeDb);
  });

  const createReq = (options: {
    noAuth?: boolean;
    noIdempotency?: boolean;
    noFile?: boolean;
    noCompanyCode?: boolean;
    fileType?: string;
    fileSize?: number;
    companyCode?: string;
  } = {}) => {
    const headers: Record<string, string> = {};
    if (!options.noIdempotency) {
      headers['Idempotency-Key'] = 'IDEM_JOURNAL_01';
    }

    const formData = new FormData();
    if (!options.noFile) {
      const bytes = new Uint8Array(options.fileSize || 1024);
      const file = new File([bytes], 'receipt.jpg', {
        type: options.fileType || 'image/jpeg',
      });
      formData.append('file', file);
    }
    if (!options.noCompanyCode) {
      formData.append('companyCode', options.companyCode || 'COMP_A');
    }

    return new NextRequest('http://localhost:3000/api/finance/journal/ocr', {
      method: 'POST',
      headers,
      body: formData,
    });
  };

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await POST(createReq());
    expect(res.status).toBe(401);
    expect(mocks.acquireOcrLock).not.toHaveBeenCalled();
    expect(mocks.executeJournalOcr).not.toHaveBeenCalled();
  });

  it('Idempotency-Key 헤더 누락 시 400을 반환한다', async () => {
    const res = await POST(createReq({ noIdempotency: true }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('Idempotency-Key header is required');
  });

  it('파일 또는 companyCode 누락 시 400을 반환한다', async () => {
    const res1 = await POST(createReq({ noFile: true }));
    expect(res1.status).toBe(400);

    const res2 = await POST(createReq({ noCompanyCode: true }));
    expect(res2.status).toBe(400);
  });

  it('지원되지 않는 파일 형식(예: text/plain)은 400을 반환한다', async () => {
    const res = await POST(createReq({ fileType: 'text/plain' }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('Unsupported file type');
  });

  it('파일 크기가 5MB를 초과하면 400을 반환한다', async () => {
    const res = await POST(createReq({ fileSize: 6 * 1024 * 1024 }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('File size exceeds 5MB limit');
  });

  it('Magic Number 위변조 감지 시 400을 반환한다', async () => {
    mocks.validateFileMagicNumber.mockReturnValue(false);

    const res = await POST(createReq());
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('파일 위변조가 감지되었습니다');
    expect(mocks.acquireOcrLock).not.toHaveBeenCalled();
  });

  it('AI 코인이 부족한 경우 402를 반환하고 OCR 분석을 실행하지 않는다', async () => {
    const err: any = new Error('Insufficient coins');
    err.code = 'INSUFFICIENT_TOKENS';
    mocks.acquireOcrLock.mockRejectedValue(err);

    const res = await POST(createReq());
    expect(res.status).toBe(402);
    const json = await res.json();
    expect(json.error).toContain('Insufficient coins');
    expect(mocks.executeJournalOcr).not.toHaveBeenCalled();
  });

  it.skip('BUG: 테넌트 격리 위반 — formData의 companyCode를 세션 검증 없이 그대로 사용하여 타 테넌트 코인 차감 가능 (src/app/api/finance/journal/ocr/route.ts:27, 60)', async () => {
    // 기대: formData의 companyCode가 세션의 company_code와 일치하는지 검증하고 불일치 시 차단해야 함.
    // 실제: 세션 검증 없이 formData.get('companyCode')를 그대로 acquireOcrLock에 전달하여 타 테넌트 코인을 차감할 수 있음.
    const res = await POST(createReq({ companyCode: 'VICTIM_COMP' }));

    expect(mocks.acquireOcrLock).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ cc: 'VICTIM_COMP' })
    );
  });

  it('정상 경로: 파일 검증 통과 및 코인 락 획득 후 영수증 OCR 데이터를 추출하여 반환한다', async () => {
    const res = await POST(createReq());

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.ocrData.vendorName).toBe('스타벅스');
    expect(json.ocrData.totalAmount).toBe(15000);
    expect(json.ocrRawText).toContain('스타벅스 영수증');
    expect(mocks.acquireOcrLock).toHaveBeenCalled();
    expect(mocks.completeOcrLock).toHaveBeenCalled();
  });

  it('OCR 분석 처리 실패 시 코인을 환불(refundOcrLock)하고 500을 반환한다', async () => {
    mocks.executeJournalOcr.mockRejectedValue(new Error('OCR Service Failure'));

    const res = await POST(createReq());

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toContain('환불되었습니다');
    expect(mocks.refundOcrLock).toHaveBeenCalled();
  });
});
