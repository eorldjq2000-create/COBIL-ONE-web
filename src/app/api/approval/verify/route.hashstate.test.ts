import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { computeApprovalContentHash } from '@/services/approval/approvalContentHash';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('GET /api/approval/verify - hashstate tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-drafter',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
  });

  const setupFirestoreMock = (docMap: Record<string, any>) => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((_col1: string) => ({
        doc: vi.fn((compCode: string) => ({
          collection: vi.fn((col2: string) => ({
            doc: vi.fn((docId: string) => ({
              get: vi.fn().mockImplementation(() => {
                const key = `${compCode}/${col2}/${docId}`;
                const data = docMap[key];
                return Promise.resolve({
                  exists: !!data,
                  data: () => data,
                });
              }),
            })),
          })),
        })),
      })),
    });
  };

  it('해시 없는 문서: has_hash false, match false 반환', async () => {
    const docData = {
      title: '과거 기안서',
      content: '해시 생성 기능 도입 전 작성된 문서',
      amount: 10000,
      doc_type: '일반품의서',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'APPROVED' }],
    };

    setupFirestoreMock({
      'COMP-A/Approvals/doc-legacy': docData,
    });

    const url = 'http://localhost:3000/api/approval/verify?collectionName=Approvals&approvalId=doc-legacy';
    const req = new NextRequest(url);
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.has_hash).toBe(false);
    expect(body.match).toBe(false);
  });

  it('해시 일치: has_hash true, match true 반환', async () => {
    const docData = {
      title: '완료 결재 문서',
      content: '정상 결재 완료 건',
      amount: 50000,
      doc_type: '지출결의서',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'APPROVED', actedAt: '2026-10-01T10:00:00Z' }],
      hashed_at: '2026-10-01T10:00:00Z',
      content_hash: '',
    };
    docData.content_hash = computeApprovalContentHash(docData);

    setupFirestoreMock({
      'COMP-A/Approvals/doc-valid': docData,
    });

    const url = 'http://localhost:3000/api/approval/verify?collectionName=Approvals&approvalId=doc-valid';
    const req = new NextRequest(url);
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.has_hash).toBe(true);
    expect(body.match).toBe(true);
    expect(body.hashed).toBe(docData.content_hash);
  });

  it('저장 후 본문(title 등) 변경: has_hash true, match false 반환', async () => {
    const originalDoc = {
      title: '원래 제목',
      content: '승인된 결재 내용',
      amount: 30000,
      doc_type: '품의서',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'APPROVED' }],
    };
    const validHash = computeApprovalContentHash(originalDoc);

    const tamperedDoc = {
      ...originalDoc,
      title: '변조된 제목',
      content_hash: validHash,
      hashed_at: '2026-10-01T10:00:00Z',
    };

    setupFirestoreMock({
      'COMP-A/Approvals/doc-tampered': tamperedDoc,
    });

    const url = 'http://localhost:3000/api/approval/verify?collectionName=Approvals&approvalId=doc-tampered';
    const req = new NextRequest(url);
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.has_hash).toBe(true);
    expect(body.match).toBe(false);
  });
});
