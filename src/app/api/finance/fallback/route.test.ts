import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as XLSX from 'xlsx';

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
let mockTxDocSet: any;

vi.mock('@/lib/firebaseAdmin', () => ({
  get db() {
    return mockDb;
  },
}));

import { POST } from './route';

describe('POST /api/finance/fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockBatch = {
      set: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };

    mockHashDocGet = vi.fn().mockResolvedValue({ exists: false });
    mockHashDocSet = vi.fn().mockResolvedValue(undefined);
    mockTxDocSet = vi.fn().mockResolvedValue(undefined);

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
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

  function createMockExcelFile(rows: any[], filename = 'bank.xlsx'): File {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    return new File([buf], filename, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
  }

  function createRequest(formData: FormData): NextRequest {
    return new NextRequest('http://localhost/api/finance/fallback', {
      method: 'POST',
      body: formData,
    });
  }

  it('401 반환: 미인증 사용자 요청', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const formData = new FormData();
    const file = createMockExcelFile([{ 거래일시: '2026-08-16', 적요: '입금', 입금액: 1000 }]);
    formData.append('file', file);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(401);
  });

  it('403 반환: 재무 쓰기 권한이 없는 일반 사용자 (canWriteFinance 없음)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const formData = new FormData();
    const file = createMockExcelFile([{ 거래일시: '2026-08-16', 적요: '입금', 입금액: 1000 }]);
    formData.append('file', file);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteFinance');
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('staff-user', 'COMP_001', 'canWriteFinance', mockDb);
  });

  it('400 반환: Magic bytes 위조 파일 업로드 시 거부 및 REJECTED 감사로그 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });

    const fakeFile = new File([Buffer.from('THIS_IS_NOT_AN_EXCEL_OR_ZIP_FILE')], 'fake.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const formData = new FormData();
    formData.append('file', fakeFile);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('시그니처');
    expect(mocks.recordRejectedAuditLog).toHaveBeenCalled();
  });

  it('409 반환: 이미 처리된 중복 파일 (Idempotent_Hashes 존재)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });
    mockHashDocGet.mockResolvedValue({ exists: true });

    const file = createMockExcelFile([{ 거래일시: '2026-08-16', 적요: '입금', 입금액: 1000 }]);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('중복 감지');
  });

  it('422 반환: 파싱 가능한 거래 데이터가 0건인 경우 가짜 데이터 미생성 및 REJECTED 감사로그 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });

    // 아무 유효 거래 컬럼이 없는 엑셀
    const emptyFile = createMockExcelFile([{ 무관한컬럼: '무관한값' }], 'empty.xlsx');
    const formData = new FormData();
    formData.append('file', emptyFile);
    formData.append('provider', 'KB_BANK');
    formData.append('channelType', 'MANUAL_BANK');

    const res = await POST(createRequest(formData));
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error).toContain('PARSE_EMPTY');
    expect(mocks.recordRejectedAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: expect.stringContaining('PARSE_EMPTY'),
        channelType: 'MANUAL_BANK',
      })
    );
    // 가짜 거래 데이터용 mockBatch.commit 또는 set이 호출되지 않음
    expect(mockBatch.commit).not.toHaveBeenCalled();
  });

  it('200 성공: 유효한 은행 명세서 정상 처리 및 성공 감사로그 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const validFile = createMockExcelFile([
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
    expect(mocks.uploadToR2Storage).toHaveBeenCalled();
    expect(mockBatch.commit).toHaveBeenCalled();
    expect(mocks.recordSuccessAuditLog).toHaveBeenCalled();
  });

  it('200 성공: 유효한 법인카드 명세서 정상 처리 (MANUAL_CARD)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const validFile = createMockExcelFile([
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
  });

  it('200 성공: 유효한 세금계산서 명세서 정상 처리 (MANUAL_VAT)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user',
      userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const validFile = createMockExcelFile([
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
    expect(mockBatch.commit).toHaveBeenCalled();
  });

  it('422 반환: 카드/부가세 파싱 불가 시 가짜 데이터 생성 없이 422 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-user',
      userData: { company_code: 'COMP_001', role: 'admin' },
    });

    const emptyFile = createMockExcelFile([{ 아무내용: '123' }], 'bad.xlsx');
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
});
