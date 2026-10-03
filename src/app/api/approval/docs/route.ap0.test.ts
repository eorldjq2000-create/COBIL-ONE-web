import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  checkModuleEntitlement: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/utils/permissions/serverPermissions", () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock("@/lib/moduleEntitlement", () => ({
  checkModuleEntitlement: mocks.checkModuleEntitlement,
}));

import { GET } from "./route";

function makeChainedQuery(docs: Array<{ id: string; data: Record<string, unknown> }> = []) {
  const q = {
    where: vi.fn(),
    limit: vi.fn(),
    get: vi.fn().mockResolvedValue({
      size: docs.length,
      docs: docs.map((d) => ({ id: d.id, data: () => d.data })),
    }),
  };
  q.where.mockReturnValue(q);
  q.limit.mockReturnValue(q);
  return q;
}

describe("GET /api/approval/docs (AP-0: 휴가 모듈 경계)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(false);
  });

  const setupEnv = (
    approvals: Array<{ id: string; data: Record<string, unknown> }>,
    leaves: Array<{ id: string; data: Record<string, unknown> }>,
    userRole = "master"
  ) => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-master",
      userData: {
        company_code: "COMP_A",
        role: userRole,
        is_approved: true,
      },
    });

    const approvQuery = makeChainedQuery(approvals);
    const leaveQuery = makeChainedQuery(leaves);

    const docMock = vi.fn().mockReturnValue({
      collection: vi.fn((c: string) => {
        if (c === "Approvals") return approvQuery;
        if (c === "LeaveRequests") return leaveQuery;
        return makeChainedQuery([]);
      }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((c: string) =>
        c === "Companies" ? { doc: docMock } : { doc: vi.fn() }
      ),
    });

    return { approvQuery, leaveQuery };
  };

  it("approval 단독 회사 master -> hr 모듈 비활성 시 휴가 문서 0건 (오류 아님)", async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: "HR module inactive" });
    const { leaveQuery } = setupEnv(
      [{ id: "app-1", data: { title: "일반 품의서", status: "PENDING", created_at: Date.now() } }],
      [{ id: "leave-1", data: { uid: "other-user", employee_name: "홍길동", status: "PENDING", created_at: Date.now() } }]
    );

    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.docs).toBeDefined();
    // Approvals 1건만 포함되고 휴가 문서는 0건이어야 함
    expect(json.docs.length).toBe(1);
    expect(json.docs[0].id).toBe("app-1");
    const leaveDocs = json.docs.filter((d: { _originalCollection?: string }) => d._originalCollection === "LeaveRequests");
    expect(leaveDocs.length).toBe(0);

    // LeaveRequests 쿼리 자체를 수행하지 않음
    expect(leaveQuery.get).not.toHaveBeenCalled();
  });

  it("hr 활성 회사 -> 휴가 문서 포함", async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    setupEnv(
      [{ id: "app-1", data: { title: "일반 품의서", status: "PENDING", created_at: Date.now() } }],
      [{ id: "leave-1", data: { uid: "other-user", employee_name: "홍길동", status: "PENDING", created_at: Date.now() } }]
    );

    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.docs).toBeDefined();
    // Approvals 1건 + LeaveRequests 1건 = 총 2건
    expect(json.docs.length).toBe(2);
    const leaveDocs = json.docs.filter((d: { _originalCollection?: string }) => d._originalCollection === "LeaveRequests");
    expect(leaveDocs.length).toBe(1);
    expect(leaveDocs[0].id).toBe("leave-1");
  });
});
