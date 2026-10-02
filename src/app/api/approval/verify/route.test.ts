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

describe('GET /api/approval/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupFirestoreMock = (docMap: Record<string, any>) => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col1: string) => ({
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

  it('해시 일치 시 match: true 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-drafter',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });

    const docData = {
      title: '지출결의서',
      content: '사무용품 구입',
      amount: 50000,
      doc_type: '지출결의서',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'APPROVED', actedAt: '2026-10-01T10:00:00Z' }],
      hashed_at: '2026-10-01T10:00:00Z',
      content_hash: '',
    };
    docData.content_hash = computeApprovalContentHash(docData);

    setupFirestoreMock({
      'COMP-A/Approvals/doc-100': docData,
    });

    const req = new NextRequest('http://localhost:3000/api/approval/verify?collectionName=Approvals&approvalId=doc-100');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.match).toBe(true);
    expect(body.hashed).toBe(docData.content_hash);
    expect(body.hashed_at).toBe('2026-10-01T10:00:00Z');
  });

  it('내용이 위변조/수정되었을 경우 match: false 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-drafter',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });

    const originalDoc = {
      title: '지출결의서',
      content: '사무용품 구입',
      amount: 50000,
      doc_type: '지출결의서',
      requester_uid: 'user-drafter',
      approval_line: [{ uid: 'appr-1', status: 'APPROVED' }],
    };
    const validHash = computeApprovalContentHash(originalDoc);

    const tamperedDoc = {
      ...originalDoc,
      amount: 5000000, // 위변조된 금액
      content_hash: validHash,
      hashed_at: '2026-10-01T10:00:00Z',
    };

    setupFirestoreMock({
      'COMP-A/Approvals/doc-100': tamperedDoc,
    });

    const req = new NextRequest('http://localhost:3000/api/approval/verify?collectionName=Approvals&approvalId=doc-100');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.match).toBe(false);
  });

  it('다른 회사 문서 접근 시 404 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-other-corp',
      userData: { company_code: 'COMP-B', role: 'admin' },
    });

    // 문서가 COMP-A에만 존재
    setupFirestoreMock({
      'COMP-A/Approvals/doc-100': { title: '비밀 문서' },
    });

    const req = new NextRequest('http://localhost:3000/api/approval/verify?collectionName=Approvals&approvalId=doc-100');
    const res = await GET(req);

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('결재 문서를 찾을 수 없습니다.');
  });
});
