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

describe('POST /api/finance/fallback - Validation & Error Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockBatch = {
      set: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };

    mockHashDocGet = vi.fn().mockResolvedValue({ exists: false });
    mockHashDocSet = vi.fn().mockResolvedValue(undefined);
    mockTxSet = vi.fn().mockResolvedValue(undefined);

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      runTransaction: vi.fn().mockImplementation(async (callback: any) => {
        return await callback({
          get: mockHashDocGet,
          set: mockTxSet,
        });
      }),
      collection: vi.fn().mockImplementation((colName: string) => ({
        doc: vi.fn().mockImplementation((docId: string) => ({
          id: docId,
          collection: vi.fn().mockImplementation((subColName: string) => ({
            doc: vi.fn().mockImplementation((subDocId: string) => ({
              id: subDocId,
              get: mockHashDocGet,
              set: mockHashDocSet,
            })),
          })),
        })),
      })),
    };

    mocks.uploadToR2Storage.mockResolvedValue(undefined);
    mocks.recordRejectedAuditLog.mockResolvedValue(undefined);
    mocks.recordSuccessAuditLog.mockResolvedValue(undefined);
  });

  it('500 반환: R2 스토리지 업로드 실패 시 status: FAILED 기록 및 거부 감사로그 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });
    mocks.uploadToR2Storage.mockRejectedValue(new Error('S3 network error'));

    const file = await createMockExcelFile([{ 거래일시: '2026-08-16', 적요: '입금', 입금액: 1000 }]);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toContain('R2 WORM 스토리지 적재 실패');
    expect(mockHashDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'FAILED' }),
      { merge: true }
    );
    expect(mocks.recordRejectedAuditLog).toHaveBeenCalled();
  });

  it('422 반환: 파싱 가능한 거래 데이터가 0건인 경우 가짜 데이터 미생성 및 REJECTED 감사로그 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });

    const emptyFile = await createMockExcelFile([{ 무관한컬럼: '무관한값' }], 'empty.xlsx');
    const formData = new FormData();
    formData.append('file', emptyFile);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toContain('PARSE_EMPTY');
    expect(mockHashDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'FAILED' }),
      { merge: true }
    );
    expect(mocks.recordRejectedAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: expect.stringContaining('PARSE_EMPTY'),
        channelType: 'MANUAL_BANK',
      })
    );
    expect(mockBatch.commit).not.toHaveBeenCalled();
  });

  it('422 반환: 카드/부가세 파싱 불가 시 가짜 데이터 생성 없이 422 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });

    const emptyFile = await createMockExcelFile([{ 아무내용: '123' }], 'bad.xlsx');
    const formData = new FormData();
    formData.append('file', emptyFile);
    formData.append('provider', 'HOMETAX');
    formData.append('channelType', 'MANUAL_VAT');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toContain('PARSE_EMPTY');
    expect(mockBatch.commit).not.toHaveBeenCalled();
  });

  it('422 반환: 대용량 청크 처리 중 일부 커밋 후 실패 시 부분 반영 관측성 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });

    // 450 rows -> 1st chunk (400) succeeds, 2nd chunk (50) fails
    const rows = Array.from({ length: 450 }, (_, i) => ({
      거래일시: `2026-08-16 10:${String(i % 60).padStart(2, '0')}:00`,
      적요: `거래_${i}`,
      입금액: 1000 + i,
      출금액: 0,
    }));

    let callCount = 0;
    mockBatch.commit.mockImplementation(async () => {
      callCount++;
      if (callCount === 2) {
        throw new Error('Firestore timeout on chunk 2');
      }
    });

    const file = await createMockExcelFile(rows, 'bank_large.xlsx');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toContain('부분 반영됨');
    expect(body.error).toContain('400건 커밋 후 실패');
    expect(mockHashDocSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'FAILED',
        committedCount: 400,
        committedBatches: 1,
      }),
      { merge: true }
    );
    expect(mocks.recordRejectedAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: expect.stringContaining('부분 반영됨'),
      })
    );
  });
});
