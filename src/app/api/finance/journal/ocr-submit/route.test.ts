import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

const jsonReq = (body: any) => new NextRequest('http://localhost/api/finance/journal/ocr-submit', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

const formReq = (company_code: string, journal: any) => {
  const fd = new FormData();
  fd.append('company_code', company_code);
  fd.append('journalData', typeof journal === 'string' ? journal : JSON.stringify(journal));
  return new NextRequest('http://localhost/api/finance/journal/ocr-submit', { method: 'POST', body: fd });
};

describe('POST /api/finance/journal/ocr-submit', () => {
  let mockDb: any;
  let journalSets: any[];
  let usersDocGet: any;

  beforeEach(() => {
    vi.clearAllMocks();
    journalSets = [];
    mocks.checkWritePermission.mockResolvedValue(true);

    usersDocGet = vi.fn().mockResolvedValue({
      exists: true, data: () => ({ name: '테스터', user_name: 'tester' }),
    });

    const mockJournalDoc = {
      set: vi.fn(async (data: any) => { journalSets.push(data); }),
    };

    mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') return { doc: vi.fn(() => ({ get: usersDocGet })) };
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              collection: vi.fn((sub: string) => ({
                doc: vi.fn(() => (sub === 'JournalEntries' ? mockJournalDoc : { get: vi.fn().mockResolvedValue({ exists: false }) })),
              })),
            })),
          };
        }
        return { doc: vi.fn() };
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('JSON 경로: canWriteFinance 권한 없으면 403 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-no-perm-json', userData: { company_code: 'COMP_A', name: '홍길동' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(jsonReq({
      company_code: 'COMP_A', totalAmount: 55000, vendorName: '스타벅스 강남점', date: '2026-09-25',
    }));

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)');
    expect(journalSets).toHaveLength(0);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('user-no-perm-json', 'COMP_A', 'canWriteFinance', mockDb);
  });

  it('multipart 경로: canWriteFinance 권한 없으면 403 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-no-perm-form', userData: { company_code: 'COMP_A', name: '홍길동' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(formReq('COMP_A', {
      type: 'MANUAL', date: '2026-09-25', total_amount: 50000, description: '권한 검증 전표',
      lines: [{ account_code: '811', debit: 50000, credit: 0 }, { account_code: '253', debit: 0, credit: 50000 }],
    }));

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('재무/회계 쓰기 권한이 없습니다. (권한: canWriteFinance)');
    expect(journalSets).toHaveLength(0);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('user-no-perm-form', 'COMP_A', 'canWriteFinance', mockDb);
  });

  it('JSON 경로: lines 811/253, status DRAFT, 10% 추정 tax_amount 저장 없음', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-ocr-1', userData: { company_code: 'COMP_A', name: '홍길동' },
    });

    const res = await POST(jsonReq({
      company_code: 'COMP_A', totalAmount: 55000, vendorName: '스타벅스 강남점', date: '2026-09-25', rawText: '영수증 합계 55,000원',
    }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);

    expect(journalSets).toHaveLength(1);
    const saved = journalSets[0];
    expect(saved.type).toBe('MANUAL');
    expect(saved.status).toBe('DRAFT');
    expect(saved.source).toBe('OCR');
    expect(saved.total_amount).toBe(55000);
    expect(saved.raw_ocr_text).toBe('영수증 합계 55,000원');
    expect(saved.tax_amount).toBeUndefined();

    // lines 차변 811 복리후생비 55,000 / 대변 253 미지급금 55,000
    expect(saved.lines).toHaveLength(2);
    expect(saved.lines[0]).toEqual({
      account_code: '811', account_name: '복리후생비', debit: 55000, credit: 0, memo: '[AI OCR 스캔] 스타벅스 강남점',
    });
    expect(saved.lines[1]).toEqual({
      account_code: '253', account_name: '미지급금', debit: 0, credit: 55000, memo: '[AI OCR 스캔] 스타벅스 강남점',
    });
  });

  it('multipart 경로: 차대 불일치 시 400 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-ocr-2', userData: { company_code: 'COMP_A', name: '홍길동' },
    });

    const res = await POST(formReq('COMP_A', {
      type: 'MANUAL', date: '2026-09-25', total_amount: 50000, description: '차대 불일치 테스트',
      lines: [
        { account_code: '811', debit: 50000, credit: 0 },
        { account_code: '253', debit: 0, credit: 40000 }, // 불일치 (50000 vs 40000)
      ],
    }));

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('전표 형식');
    expect(journalSets).toHaveLength(0); // 쓰기 0회
  });

  it('multipart 경로: 클라이언트가 status POSTED 주입해도 서버에서 DRAFT 강제', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-ocr-3', userData: { company_code: 'COMP_A', name: '홍길동' },
    });

    const res = await POST(formReq('COMP_A', {
      type: 'MANUAL', date: '2026-09-25', total_amount: 30000, description: '승인 변조 시도 전표', status: 'POSTED',
      lines: [
        { account_code: '811', debit: 30000, credit: 0 },
        { account_code: '253', debit: 0, credit: 30000 },
      ],
    }));

    expect(res.status).toBe(200);

    expect(journalSets).toHaveLength(1);
    expect(journalSets[0].status).toBe('DRAFT'); // 강제 DRAFT 확인
  });
});
