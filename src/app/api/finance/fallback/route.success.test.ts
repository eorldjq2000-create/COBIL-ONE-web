import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockExcelFile, createRequest } from './route.test-utils';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  uploadToR2Storage: vi.fn(),
  recordRejectedAuditLog: vi.fn(),
  recordSuccessAuditLog: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('./services/storageAndAudit', () => ({
  uploadToR2Storage: mocks.uploadToR2Storage,
  recordRejectedAuditLog: mocks.recordRejectedAuditLog,
  recordSuccessAuditLog: mocks.recordSuccessAuditLog,
}));

let mockDb: any;
let mockBatch: any;
let mockHashDocGet: any;
let mockHashDocSet: any;
let mockTxSet: any;

vi.mock('@/lib/firebaseAdmin', () => ({
  get db() {
    return mockDb;
  },
}));

import { POST } from './route';

describe('POST /api/finance/fallback - Success Cases', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockBatch = { set: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
    mockHashDocGet = vi.fn().mockResolvedValue({ exists: false });
    mockHashDocSet = vi.fn().mockResolvedValue(undefined);
    mockTxSet = vi.fn().mockResolvedValue(undefined);

    mockDb = {
      getAll: vi.fn(async (...refs: any[]) => refs.map((ref: any) => ({ id: ref?.id || 'mock-id', exists: false, data: () => undefined }))),
      batch: vi.fn().mockReturnValue(mockBatch),
      runTransaction: vi.fn(async (cb: any) => cb({ get: mockHashDocGet, set: mockTxSet })),
      collection: vi.fn((_col: string) => ({
        doc: vi.fn((docId: string) => ({
          id: docId,
          collection: vi.fn((_sub: string) => ({
            doc: vi.fn((subId: string) => ({ id: subId, get: mockHashDocGet, set: mockHashDocSet, create: vi.fn().mockResolvedValue(undefined) })),
          })),
        })),
      })),
    };

    mocks.uploadToR2Storage.mockResolvedValue(undefined);
    mocks.recordRejectedAuditLog.mockResolvedValue(undefined);
    mocks.recordSuccessAuditLog.mockResolvedValue(undefined);
  });

  it('200 성공: 유효한 은행 명세서 정상 처리 및 성공 감사로그 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const validFile = await createMockExcelFile([
      { 거래일시: '2026-08-16', 적요: '거래처 결제대금', 입금액: 5000000, 출금액: 0 },
      { 거래일시: '2026-08-16', 적요: '서버 호스팅비', 입금액: 0, 출금액: 150000 },
    ]);

    const formData = new FormData();
    formData.append('file', validFile);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mockTxSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'PENDING' })
    );
    expect(mocks.uploadToR2Storage).toHaveBeenCalled();
    expect(mockBatch.commit).toHaveBeenCalled();
    expect(mockHashDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'COMPLETED' }),
      { merge: true }
    );
    expect(mocks.recordSuccessAuditLog).toHaveBeenCalled();
  });

  it('200 성공: 유효한 법인카드 명세서 정상 처리 (MANUAL_CARD)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const validFile = await createMockExcelFile([
      { 승인일시: '2026-08-16 12:30:00', 가맹점명: '스타벅스', 승인금액: 15000, 카드번호: '9411-****-****-1234' },
    ]);

    const formData = new FormData();
    formData.append('file', validFile);
    formData.append('provider', 'KB_CARD');
    formData.append('channelType', 'MANUAL_CARD');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mockBatch.commit).toHaveBeenCalled();
    expect(mockHashDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'COMPLETED' }),
      { merge: true }
    );
  });

  it('200 성공: 유효한 세금계산서 명세서 정상 처리 (MANUAL_VAT)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const validFile = await createMockExcelFile([
      { 작성일자: '2026-08-16', 공급받는자상호: '(주)코빌원', 공급가액: 1000000, 세액: 100000, 구분: '매입' },
    ]);

    const formData = new FormData();
    formData.append('file', validFile);
    formData.append('provider', 'HOMETAX');
    formData.append('channelType', 'MANUAL_VAT');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.journal_skipped).toBe(0);
    expect(mockBatch.commit).toHaveBeenCalled();
    expect(mockBatch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'MANUAL',
        source: 'PURCHASE_VAT',
        total_amount: 100000,
        lines: expect.arrayContaining([
          expect.objectContaining({ account_code: '135', debit: 100000 }),
          expect.objectContaining({ account_code: '251', credit: 100000 }),
        ]),
      })
    );
    expect(mockHashDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'COMPLETED' }),
      { merge: true }
    );
  });

  it('200 성공: 세금계산서 구분 누락 행이 있으면 journal_skipped 건수가 응답에 실린다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const validFile = await createMockExcelFile([
      { 작성일자: '2026-08-16', 공급받는자상호: '(주)코빌원', 공급가액: 1000000, 세액: 100000 },
    ]);

    const formData = new FormData();
    formData.append('file', validFile);
    formData.append('provider', 'HOMETAX');
    formData.append('channelType', 'MANUAL_VAT');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.journal_skipped).toBe(1);
  });
});
