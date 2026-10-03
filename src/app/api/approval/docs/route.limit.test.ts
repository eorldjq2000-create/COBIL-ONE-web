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

function makeQuery(size: number) {
  const q = {
    where: vi.fn(),
    limit: vi.fn(),
    get: vi.fn().mockResolvedValue({ size, docs: [] }),
  };
  q.where.mockReturnValue(q);
  q.limit.mockReturnValue(q);
  return q;
}

describe("GET /api/approval/docs 조회 상한", () => {
  let approvQuery: ReturnType<typeof makeQuery>;
  let leaveQuery: ReturnType<typeof makeQuery>;

  const setup = (approvalSize: number, leaveSize: number) => {
    approvQuery = makeQuery(approvalSize);
    leaveQuery = makeQuery(leaveSize);
    const docMock = vi.fn().mockReturnValue({
      collection: vi.fn((c: string) => (c === "Approvals" ? approvQuery : leaveQuery)),
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          subscriptionStatus: "ACTIVE",
          activeModules: { hr: { status: "ACTIVE" } },
        }),
      }),
    });
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: docMock })) });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(false);
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: "u-1", userData: { company_code: "COMP_A", role: "staff", rank: "사원", is_approved: true },
    });
  });

  const call = () => GET(new NextRequest("http://localhost/api/approval/docs?month=2026-09"));

  it("쿼리 4개 모두 limit(1000)", async () => {
    setup(0, 0);
    const res = await call();
    expect(res.status).toBe(200);
    expect(approvQuery.limit).toHaveBeenCalledTimes(2);
    expect(leaveQuery.limit).toHaveBeenCalledTimes(2);
    for (const q of [approvQuery, leaveQuery]) {
      for (const callArgs of q.limit.mock.calls) expect(callArgs[0]).toBe(1000);
    }
  });

  it("한 쿼리가 1000건이면 truncated true", async () => {
    setup(1000, 0);
    const body = await (await call()).json();
    expect(body.truncated).toBe(true);
  });

  it("휴가 쿼리가 1000건이면 truncated true", async () => {
    setup(0, 1000);
    const body = await (await call()).json();
    expect(body.truncated).toBe(true);
  });

  it("999건이면 truncated 없음", async () => {
    setup(999, 999);
    const body = await (await call()).json();
    expect(body.truncated).toBeUndefined();
  });
});
