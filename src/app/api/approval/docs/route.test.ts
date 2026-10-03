import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/utils/permissions/serverPermissions", () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

import { GET } from "./route";

function makeChainedQuery(docs: Array<{ id: string; data: Record<string, unknown> }> = []) {
  const q = {
    where: vi.fn(),
    limit: vi.fn(),
    get: vi.fn().mockResolvedValue({ size: docs.length, docs: docs.map((d) => ({ id: d.id, data: () => d.data })) }),
  };
  q.where.mockReturnValue(q);
  q.limit.mockReturnValue(q);
  return q;
}

const mockActiveHrGet = () =>
  vi.fn().mockResolvedValue({
    exists: true,
    data: () => ({ subscriptionStatus: "ACTIVE", activeModules: { hr: { status: "ACTIVE" } } }),
  });

describe("GET /api/approval/docs", () => {
  let docMock: ReturnType<typeof vi.fn>;
  let approvQuery: ReturnType<typeof makeChainedQuery>;
  let leaveQuery: ReturnType<typeof makeChainedQuery>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(false);
    approvQuery = makeChainedQuery([]);
    leaveQuery = makeChainedQuery([]);

    docMock = vi.fn().mockReturnValue({
      collection: vi.fn((c: string) => (c === "Approvals" ? approvQuery : c === "LeaveRequests" ? leaveQuery : makeChainedQuery([]))),
      get: mockActiveHrGet(),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((c: string) => (c === "Companies" ? { doc: docMock } : { doc: vi.fn() })),
    });
  });

  it("무인증 401·조회 0회", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("승인 대기 403·조회 0회", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "u-pend", userData: { company_code: "COMP_A", role: "staff", is_approved: false },
    });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));
    expect(res.status).toBe(403);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("month '2026-13' 400", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "u-1", userData: { company_code: "COMP_A", is_approved: true },
    });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-13"));
    expect(res.status).toBe(400);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("쿼리 company_code=OTHER 무시(토큰 회사로 조회)", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "u-1", userData: { company_code: "COMP_TOKEN", is_approved: true },
    });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09&company_code=OTHER"));
    expect(res.status).toBe(200);
    expect(docMock).toHaveBeenCalledWith("COMP_TOKEN");
    expect(docMock).not.toHaveBeenCalledWith("OTHER");
  });

  it("사원은 본인·결재선 휴가만, 이사는 전체", async () => {
    const leaves = [
      { id: "leave-self", data: { uid: "staff-1", employee_name: "사원1", created_at: 100 } },
      { id: "leave-line", data: { uid: "other-1", employee_name: "타인1", approval_line: [{ approverUid: "staff-1" }], created_at: 200 } },
      { id: "leave-other", data: { uid: "other-2", employee_name: "타인2", approval_line: [{ approverUid: "someone" }], created_at: 300 } },
    ];
    leaveQuery = makeChainedQuery(leaves);
    docMock.mockReturnValue({
      collection: vi.fn((c: string) => (c === "LeaveRequests" ? leaveQuery : approvQuery)),
      get: mockActiveHrGet(),
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "staff-1", userData: { company_code: "COMP_A", rank: "사원", role: "staff", is_approved: true },
    });
    const resStaff = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));
    const bodyStaff = await resStaff.json();
    expect(bodyStaff.docs.map((d: { id: string }) => d.id)).toEqual(["leave-line", "leave-self"]);

    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "dir-1", userData: { company_code: "COMP_A", rank: "이사", role: "staff", is_approved: true },
    });
    const resDir = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));
    const bodyDir = await resDir.json();
    expect(bodyDir.docs.map((d: { id: string }) => d.id)).toEqual(["leave-other", "leave-line", "leave-self"]);
  });

  it("응답 created_at 이 숫자", async () => {
    approvQuery = makeChainedQuery([{ id: "appr-1", data: { title: "문서1", created_at: { toMillis: () => 1727481600000 } } }]);
    docMock.mockReturnValue({
      collection: vi.fn((c: string) => (c === "Approvals" ? approvQuery : leaveQuery)),
      get: mockActiveHrGet(),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "u-hq", userData: { company_code: "COMP_A", branch_id: "HQ", rank: "이사", is_approved: true },
    });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));
    const body = await res.json();
    expect(typeof body.docs[0].created_at).toBe("number");
    expect(body.docs[0].created_at).toBe(1727481600000);
  });

  it("where 목 인자: status==PENDING 및 KST 월초·월말 범위", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "u-1", userData: { company_code: "COMP_A", is_approved: true },
    });
    await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-02"));
    expect(approvQuery.where).toHaveBeenCalledWith("status", "==", "PENDING");
    const calls = approvQuery.where.mock.calls;
    expect(calls[0]).toEqual(["status", "==", "PENDING"]);
    expect(calls[1][0]).toBe("created_at");
    expect(calls[1][1]).toBe(">=");
    expect(calls[1][2].toMillis()).toBe(new Date("2026-02-01T00:00:00+09:00").getTime());
    expect(calls[2][0]).toBe("created_at");
    expect(calls[2][1]).toBe("<=");
    expect(calls[2][2].toMillis()).toBe(new Date("2026-02-28T23:59:59.999+09:00").getTime());
  });

  it("사용자 branch_id '강남' Approvals 필터링: '부산' 제외, '강남'·null 수신", async () => {
    const apps = [
      { id: "app-busan", data: { title: "부산", branch_id: "부산", created_at: 100 } },
      { id: "app-gangnam", data: { title: "강남", branch_id: "강남", created_at: 200 } },
      { id: "app-null", data: { title: "본사", branch_id: null, created_at: 300 } },
    ];
    approvQuery = makeChainedQuery(apps);
    docMock.mockReturnValue({
      collection: vi.fn((c: string) => (c === "Approvals" ? approvQuery : leaveQuery)),
      get: mockActiveHrGet(),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "u-gn", userData: { company_code: "COMP_A", branch_id: "강남", rank: "이사", is_approved: true },
    });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-02"));
    const body = await res.json();
    const ids = body.docs.map((d: { id: string }) => d.id);
    expect(ids).toContain("app-gangnam");
    expect(ids).toContain("app-null");
    expect(ids).not.toContain("app-busan");
  });

  it("checkViewPermission true 면 사원이 타인 휴가 수신", async () => {
    mocks.checkViewPermission.mockResolvedValue(true);
    leaveQuery = makeChainedQuery([{ id: "lr-other", data: { uid: "other-u", employee_name: "타인", created_at: 100 } }]);
    docMock.mockReturnValue({
      collection: vi.fn((c: string) => (c === "LeaveRequests" ? leaveQuery : approvQuery)),
      get: mockActiveHrGet(),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "staff-1", userData: { company_code: "COMP_A", role: "staff", rank: "사원", is_approved: true },
    });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-02"));
    const body = await res.json();
    expect(body.docs.map((d: { id: string }) => d.id)).toContain("lr-other");
  });

  it("master 이면서 is_approved false 는 200", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "m-1", userData: { company_code: "COMP_A", role: "master", is_approved: false },
    });
    const res = await GET(new NextRequest("http://localhost/api/approval/docs?month=2026-02"));
    expect(res.status).toBe(200);
  });
});
