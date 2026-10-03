import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('GET /api/approval/doc', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const setupFirestoreMock = (docMap: Record<string, unknown>) => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col1: string) => ({
        doc: vi.fn((compCode: string) => ({
          collection: vi.fn((col2: string) => ({
            doc: vi.fn((docId: string) => ({
              get: vi.fn().mockImplementation(() => {
                const key = `${compCode}/${col2}/${docId}`;
                const data = docMap[key];
                return Promise.resolve({
                  id: docId,
                  exists: Boolean(data),
                  data: () => data,
                });
              }),
            })),
          })),
        })),
      })),
    });
  };

  it('무관한 사원은 문서를 볼 수 없어 404 반환 (존재 노출 방지)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'unrelated-staff',
      userData: {
        company_code: 'COMP-A',
        role: 'staff',
        rank: '사원',
        branch_id: 'HQ',
        is_approved: true,
      },
    });

    setupFirestoreMock({
      'COMP-A/Approvals/doc-100': {
        title: '비품 구매 신청',
        requester_uid: 'requester-1',
        status: 'PENDING',
        approval_line: [{ uid: 'approver-1', status: 'PENDING' }],
      },
    });

    const req = new NextRequest('http://localhost/api/approval/doc?id=doc-100');
    const res = await GET(req);

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('결재 문서를 찾을 수 없습니다.');
  });

  it('참여자(기안자/결재자)는 200과 함께 ISO 날짜 및 서명을 반환받음', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'approver-1',
      userData: {
        company_code: 'COMP-A',
        role: 'staff',
        rank: '팀장',
        is_approved: true,
      },
    });

    const mockDate = new Date('2026-10-01T09:00:00.000Z');
    setupFirestoreMock({
      'COMP-A/Approvals/doc-200': {
        title: '지출결의서',
        requester_uid: 'drafter-1',
        requester_stamp_url: 'https://storage/stamp.png',
        created_at: { toDate: () => mockDate },
        status: 'PENDING',
        approval_line: [
          {
            uid: 'approver-1',
            status: 'PENDING',
            stamp_url: 'https://storage/approver1.png',
          },
        ],
      },
    });

    const req = new NextRequest('http://localhost/api/approval/doc?id=doc-200');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.doc.id).toBe('doc-200');
    expect(body.doc.created_at).toBe('2026-10-01T09:00:00.000Z');
    expect(body.doc.requester_stamp_url).toBe('https://storage/stamp.png');
    expect(body.doc.approval_line[0].stamp_url).toBe('https://storage/approver1.png');
  });

  it('병렬 합의자도 참여자로서 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'parallel-2',
      userData: {
        company_code: 'COMP-A',
        role: 'staff',
        rank: '과장',
        is_approved: true,
      },
    });

    setupFirestoreMock({
      'COMP-A/Approvals/doc-300': {
        title: '신규 프로젝트 품의',
        requester_uid: 'drafter-1',
        status: 'PENDING',
        approval_line: [
          {
            mode: 'ALL',
            status: 'PENDING',
            approvers: [
              { uid: 'parallel-1', status: 'APPROVED' },
              { uid: 'parallel-2', status: 'PENDING' },
            ],
          },
        ],
      },
    });

    const req = new NextRequest('http://localhost/api/approval/doc?id=doc-300');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.doc.id).toBe('doc-300');
  });

  it('다른 회사 사용자는 타사 문서를 조회할 수 없고 404 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b',
      userData: {
        company_code: 'COMP-B',
        role: 'master',
        is_approved: true,
      },
    });

    // 문서가 COMP-A에만 존재
    setupFirestoreMock({
      'COMP-A/Approvals/doc-secret': {
        title: 'COMP-A 기밀 문서',
        requester_uid: 'user-a',
        status: 'PENDING',
      },
    });

    const req = new NextRequest('http://localhost/api/approval/doc?id=doc-secret');
    const res = await GET(req);

    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('결재 문서를 찾을 수 없습니다.');
  });

  it('존재하지 않는 문서 ID 요청 시 404 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-a',
      userData: {
        company_code: 'COMP-A',
        role: 'master',
        is_approved: true,
      },
    });

    setupFirestoreMock({});

    const req = new NextRequest('http://localhost/api/approval/doc?id=non-existent');
    const res = await GET(req);

    expect(res.status).toBe(404);
  });
});
