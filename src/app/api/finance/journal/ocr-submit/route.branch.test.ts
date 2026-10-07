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

const jsonReq = (body: any) =>
  new NextRequest('http://localhost/api/finance/journal/ocr-submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('ocr-submit branch isolation', () => {
  let mockDb: any;
  let journalSets: any[];
  let usersDocGet: any;

  beforeEach(() => {
    vi.clearAllMocks();
    journalSets = [];
    mocks.checkWritePermission.mockResolvedValue(true);

    usersDocGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ name: '테스터', user_name: 'tester' }),
    });

    const mockJournalDoc = {
      set: vi.fn(async (data: any) => {
        journalSets.push(data);
      }),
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

  it('(a) 작성자 branch_uid B1 -> JournalEntries에 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: 'COMPANY_A', role: 'admin', branch_uid: 'B1' },
    });

    const res = await POST(jsonReq({
      company_code: 'COMPANY_A',
      totalAmount: 50000,
      vendorName: '식당',
    }));

    expect(res.status).toBe(200);
    expect(journalSets.length).toBe(1);
    expect(journalSets[0].branch_uid).toBe('B1');
    expect(journalSets[0]).toEqual({
      id: expect.any(String),
      type: 'MANUAL',
      date: expect.any(String),
      total_amount: 50000,
      description: '[AI OCR 스캔] 식당',
      status: 'DRAFT',
      source: 'OCR',
      client_name: '식당',
      vendor_name: '식당',
      raw_ocr_text: '',
      lines: [
        { account_code: '811', account_name: '복리후생비', debit: 50000, credit: 0, memo: '[AI OCR 스캔] 식당' },
        { account_code: '253', account_name: '미지급금', debit: 0, credit: 50000, memo: '[AI OCR 스캔] 식당' },
      ],
      r2_object_key: null,
      created_at: 'server-timestamp',
      created_by: 'u_b1',
      creator_name: '테스터',
      branch_uid: 'B1',
    });
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_hq',
      userData: { company_code: 'COMPANY_A', role: 'admin' },
    });

    const res = await POST(jsonReq({
      company_code: 'COMPANY_A',
      totalAmount: 30000,
      vendorName: '카페',
    }));

    expect(res.status).toBe(200);
    expect(journalSets.length).toBe(1);
    expect(journalSets[0].branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b2',
      userData: { company_code: 'COMPANY_A', role: 'admin', branch_uid: 'B2' },
    });

    const res = await POST(jsonReq({
      company_code: 'COMPANY_A',
      totalAmount: 30000,
      vendorName: '카페',
      branch_uid: 'X_HACK',
    }));

    expect(res.status).toBe(200);
    expect(journalSets.length).toBe(1);
    expect(journalSets[0].branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_noperm',
      userData: { company_code: 'COMPANY_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(jsonReq({
      company_code: 'COMPANY_A',
      totalAmount: 30000,
      vendorName: '카페',
    }));

    expect(res.status).toBe(403);
    expect(journalSets.length).toBe(0);
  });
});
