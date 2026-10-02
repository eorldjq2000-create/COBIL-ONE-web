import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), validateSpreadsheetFile: vi.fn(), worksheetToJson: vi.fn(),
  increment: vi.fn((n) => `increment-${n}`), serverTimestamp: vi.fn(() => 'server-timestamp'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/excelValidation', () => ({ validateSpreadsheetFile: mocks.validateSpreadsheetFile, BATCH_CHUNK_SIZE: 400 }));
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

describe('POST /api/hr/staff-invites/import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.validateSpreadsheetFile.mockReturnValue(null);
  });

  const createFakeFormDataRequest = (mode = 'preview') => {
    const formData = new FormData();
    const blob = new Blob(['fake content'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    formData.append('file', blob, 'staff.xlsx');
    formData.append('mode', mode);
    return new NextRequest('http://localhost:3000/api/hr/staff-invites/import', { method: 'POST', body: formData });
  };

  it('rejects caller without master/admin role with 403', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user-staff', userData: { role: 'staff', company_code: 'COMP-A' } });
    const res = await POST(createFakeFormDataRequest('preview'));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('FORBIDDEN');
  });

  it('runs preview mode with zero writes and returns seat and row summary', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: { role: 'admin', rank: '부장', company_code: 'COMP-A' } });
    mocks.worksheetToJson.mockReturnValue([
      { 이름: '김민수', 직급: '대리', 부서: '영업', 사번: 'A-101', 주민번호: '900101-1234567' },
      { 이름: '이영희', 직급: '사원', 부서: '개발', 사번: 'A-102' },
    ]);

    const setMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }) }),
          collection: vi.fn(() => ({ where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })),
        })),
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
      })),
      runTransaction: vi.fn(),
    });

    const res = await POST(createFakeFormDataRequest('preview'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.mode).toBe('preview');
    expect(body.valid).toBe(2);
    expect(body.ignoredColumns).toContain('주민번호');
    expect(body.seat.allowed).toBe(true);
    expect(setMock).not.toHaveBeenCalled();
  });

  it('rejects commit mode when there are row errors (all-or-nothing)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: { role: 'admin', rank: '과장', company_code: 'COMP-A' } });
    mocks.worksheetToJson.mockReturnValue([{ 이름: '김민수', 직급: '대리' }, { 이름: '박부장', 직급: '부장' }]);

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }) }),
          collection: vi.fn(() => ({ where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })),
        })),
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
      })),
      runTransaction: vi.fn(),
    });

    const res = await POST(createFakeFormDataRequest('commit'));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('ROWS_INVALID');
  });

  it('commits successfully in single transaction and returns codes and links', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'master-1', userData: { role: 'master', company_code: 'COMP-A' } });
    mocks.worksheetToJson.mockReturnValue([
      { 이름: '김민수', 직급: '대리', 부서: '영업', 사번: 'A-101' },
      { 이름: '이영희', 직급: '사원', 부서: '개발', 사번: 'A-102' },
    ]);

    const setMock = vi.fn();
    const updateMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }) }),
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ id: 'new-inv-doc' })),
            where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
          })),
        })),
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
      })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ planType: 'COMPANY_15', currentStaffCount: 2 }), docs: [] }),
        set: setMock, update: updateMock,
      })),
    });

    const res = await POST(createFakeFormDataRequest('commit'));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.mode).toBe('commit');
    expect(body.created).toBe(2);
    expect(body.items[0].code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(res.headers.get('Cache-Control')).toBe('no-store, private');
    expect(setMock).toHaveBeenCalledTimes(2);
    expect(updateMock).toHaveBeenCalledTimes(1);
  });
});
