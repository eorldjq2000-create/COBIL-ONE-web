import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  validateSpreadsheetFile: vi.fn(),
  worksheetToJson: vi.fn(),
  increment: vi.fn((n) => `increment-${n}`),
  serverTimestamp: vi.fn(() => 'server-timestamp'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/excelValidation', () => ({
  validateSpreadsheetFile: mocks.validateSpreadsheetFile,
  BATCH_CHUNK_SIZE: 400,
}));
vi.mock('@/lib/excel/exceljsRead', () => ({ worksheetToJson: mocks.worksheetToJson }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { increment: mocks.increment, serverTimestamp: mocks.serverTimestamp },
  Timestamp: { fromDate: vi.fn((d) => ({ toDate: () => d })) },
}));
vi.mock('exceljs', () => {
  class MockWorkbook {
    xlsx = { load: vi.fn().mockResolvedValue(undefined) };
    worksheets = [{ id: 1 }];
  }
  return { default: { Workbook: MockWorkbook } };
});

import { POST } from './route';

describe('POST /api/hr/staff-invites/import - Retries & Concurrency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.validateSpreadsheetFile.mockReturnValue(null);
  });

  const createRequest = () => {
    const formData = new FormData();
    const blob = new Blob(['dummy content'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    formData.append('file', blob, 'staff.xlsx');
    formData.append('mode', 'commit');
    return new NextRequest('http://localhost:3000/api/hr/staff-invites/import', {
      method: 'POST',
      body: formData,
    });
  };

  it('maintains exact items length when runTransaction retries callback twice', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', company_code: 'COMP-A' },
    });
    mocks.worksheetToJson.mockReturnValue([
      { 이름: '김민수', 직급: '대리', 부서: '영업', 사번: 'A-101' },
      { 이름: '이영희', 직급: '사원', 부서: '개발', 사번: 'A-102' },
    ]);

    const setMock = vi.fn();
    const updateMock = vi.fn();
    let callbackAttempts = 0;

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((id: string) => ({
          id,
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }),
          }),
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ id: 'inv-doc-id' })),
            where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
          })),
        })),
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
      })),
      runTransaction: vi.fn(async (cb) => {
        const transactionObj = {
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }),
            docs: [],
          }),
          set: setMock,
          update: updateMock,
        };
        callbackAttempts++;
        await cb(transactionObj);
        callbackAttempts++;
        return await cb(transactionObj);
      }),
    });

    const res = await POST(createRequest());
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.mode).toBe('commit');
    expect(body.created).toBe(2);
    expect(body.items).toHaveLength(2);
    expect(callbackAttempts).toBe(2);
  });

  it('rejects with 409 DUPLICATE_EMPLOYEE_ID and 0 writes when duplicate appears in transaction', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', company_code: 'COMP-A' },
    });
    mocks.worksheetToJson.mockReturnValue([
      { 이름: '김민수', 직급: '대리', 부서: '영업', 사번: 'A-101' },
    ]);

    const setMock = vi.fn();
    const updateMock = vi.fn();

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((id: string) => ({
          id,
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }),
          }),
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ id: 'inv-doc-id' })),
            where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
          })),
        })),
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
      })),
      runTransaction: vi.fn(async (cb) => {
        return await cb({
          get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
            if (ref?.id === 'COMP-A') {
              return { exists: true, data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }) };
            }
            return {
              docs: [{ data: () => ({ employee_id: 'A-101' }) }],
            };
          }),
          set: setMock,
          update: updateMock,
        });
      }),
    });

    const res = await POST(createRequest());
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('DUPLICATE_EMPLOYEE_ID');
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  });
});
