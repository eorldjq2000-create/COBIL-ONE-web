import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  requireWarehouseWrite: vi.fn(),
  importParcelBill: vi.fn(),
}));

vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/dispatch/requireWarehouseWrite', () => ({ requireWarehouseWrite: mocks.requireWarehouseWrite }));
vi.mock('@/services/logistics/freightBillImport', () => ({ importParcelBill: mocks.importParcelBill }));

describe('POST /api/logistics/freight/parcel/import', () => {
  const authUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' } };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireWarehouseWrite.mockResolvedValue(null);
    mocks.verifyUser.mockResolvedValue(authUser);
  });

  it('비로그인 401 및 권한부족 403 시 서비스 호출 없이 no-store를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: '인증 필요', status: 401 });
    const req1 = new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST' });
    const res1 = await POST(req1);
    expect(res1.status).toBe(401);
    expect(res1.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.importParcelBill).not.toHaveBeenCalled();

    mocks.verifyUser.mockResolvedValue(authUser);
    mocks.requireWarehouseWrite.mockResolvedValue(
      NextResponse.json({ error: '권한 없음' }, { status: 403 })
    );
    const req2 = new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST' });
    const res2 = await POST(req2);
    expect(res2.status).toBe(403);
    expect(res2.headers.get('Cache-Control')).toBe('no-store');
    expect(mocks.importParcelBill).not.toHaveBeenCalled();
  });

  it('Content-Length 3MB 초과 시 413을 반환하고 본문을 읽지 않는다', async () => {
    const req = new NextRequest('http://localhost/api/logistics/freight/parcel/import', {
      method: 'POST',
      headers: { 'content-length': '3145729' },
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.code).toBe('FILE_TOO_LARGE');
    expect(mocks.importParcelBill).not.toHaveBeenCalled();
  });

  it('폼 파싱 실패, month 누락, file이 문자열인 경우 400 INVALID_FORM을 반환한다', async () => {
    const reqBadForm = new NextRequest('http://localhost/api/logistics/freight/parcel/import', {
      method: 'POST',
      body: 'not a multipart',
      headers: { 'content-type': 'text/plain' },
    });
    const res1 = await POST(reqBadForm);
    expect(res1.status).toBe(400);
    expect((await res1.json()).code).toBe('INVALID_FORM');

    const fdNoMonth = new FormData();
    fdNoMonth.append('carrier', 'CJ');
    fdNoMonth.append('file', new Blob(['abc']), 'a.xlsx');
    const res2 = await POST(new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST', body: fdNoMonth }));
    expect(res2.status).toBe(400);
    expect((await res2.json()).code).toBe('INVALID_FORM');

    const fdFileStr = new FormData();
    fdFileStr.append('month', '2026-10');
    fdFileStr.append('carrier', 'CJ');
    fdFileStr.append('file', 'plain-string');
    const res3 = await POST(new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST', body: fdFileStr }));
    expect(res3.status).toBe(400);
    expect((await res3.json()).code).toBe('INVALID_FORM');
  });

  it('file.size 2MB 초과 시 413 FILE_TOO_LARGE를 반환한다', async () => {
    const largeBlob = new Blob([new Uint8Array(2097153)]);
    const fd = new FormData();
    fd.append('month', '2026-10');
    fd.append('carrier', 'CJ');
    fd.append('file', largeBlob, 'big.xlsx');
    const res = await POST(new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST', body: fd }));
    expect(res.status).toBe(413);
    expect((await res.json()).code).toBe('FILE_TOO_LARGE');
    expect(mocks.importParcelBill).not.toHaveBeenCalled();
  });

  it('정상 호출 시 userData.company_code 사용 및 파라미터를 올바르게 전달한다', async () => {
    mocks.importParcelBill.mockResolvedValue({ matched: 5, rows_total: 5 });
    const blob = new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])]);
    const fd = new FormData();
    fd.append('month', '2026-10');
    fd.append('carrier', 'CJ대한통운');
    fd.append('cc', 'INJECTED_CC'); // 무시되어야 함
    fd.append('file', blob, 'invoice.xlsx');

    const res = await POST(new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST', body: fd }));
    expect(res.status).toBe(200);
    expect(mocks.importParcelBill).toHaveBeenCalledWith(
      expect.anything(),
      'COMP_A',
      expect.objectContaining({ month: '2026-10', carrier: 'CJ대한통운', fileName: 'invoice.xlsx' }),
      expect.objectContaining({ uid: 'u1' })
    );
  });

  it('서비스가 던진 details.headers 및 500 내부 에러 마스킹을 검증한다', async () => {
    const headerErr = Object.assign(new Error('머리글 없음'), {
      status: 400,
      code: 'HEADER_NOT_FOUND',
      details: { headers: ['순번', '일자'] },
    });
    mocks.importParcelBill.mockRejectedValue(headerErr);

    const fd1 = new FormData();
    fd1.append('month', '2026-10');
    fd1.append('carrier', 'CJ');
    fd1.append('file', new Blob([new Uint8Array([0x50, 0x4b])]), 'noheader.xlsx');
    const res1 = await POST(new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST', body: fd1 }));
    expect(res1.status).toBe(400);
    const body1 = await res1.json();
    expect(body1.code).toBe('HEADER_NOT_FOUND');
    expect(body1.details).toEqual({ headers: ['순번', '일자'] });

    mocks.importParcelBill.mockRejectedValue(new Error('Fatal Secret Crash Details'));
    const fd2 = new FormData();
    fd2.append('month', '2026-10');
    fd2.append('carrier', 'CJ');
    fd2.append('file', new Blob([new Uint8Array([0x50, 0x4b])]), 'crash.xlsx');
    const res2 = await POST(new NextRequest('http://localhost/api/logistics/freight/parcel/import', { method: 'POST', body: fd2 }));
    expect(res2.status).toBe(500);
    const body2 = await res2.json();
    expect(body2.error).toBe('택배 청구서 올리기에 실패했습니다.');
    expect(JSON.stringify(body2)).not.toContain('Fatal Secret Crash');
  });
});
