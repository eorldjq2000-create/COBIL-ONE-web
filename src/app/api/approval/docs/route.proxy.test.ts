import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { toKstDateString } from "@/lib/kst";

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
  const q: any = {
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({
      size: docs.length,
      docs: docs.map((d) => ({ id: d.id, data: () => d.data })),
    }),
  };
  return q;
}

const mockActiveHrGet = () =>
  vi.fn().mockResolvedValue({
    exists: true,
    data: () => ({ subscriptionStatus: "ACTIVE", activeModules: { hr: { status: "ACTIVE" } } }),
  });

describe("GET /api/approval/docs (proxy delegation)", () => {
  const company_code = "COMP_PROXY";
  const proxyUid = "u_proxy_staff";
  const delegatorUid = "u_delegator_mgr";
  const today = toKstDateString();

  let approvDocs: Array<{ id: string; data: Record<string, unknown> }>;
  let delegationDocs: Array<{ id: string; data: Record<string, unknown> }>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(false);
    approvDocs = [];
    delegationDocs = [];

    const mockApprovQuery = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockImplementation(async () => ({
        size: approvDocs.length,
        docs: approvDocs.map((d) => ({ id: d.id, data: () => d.data })),
      })),
    };

    const mockDelegationQuery = {
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockImplementation(async () => ({
        docs: delegationDocs.map((d) => ({ id: d.id, data: () => d.data })),
      })),
    };

    const docMock = vi.fn().mockImplementation(() => ({
      collection: vi.fn((colName: string) => {
        if (colName === "Approvals") return mockApprovQuery;
        if (colName === "ProxyDelegations") return mockDelegationQuery;
        return makeChainedQuery([]);
      }),
      get: mockActiveHrGet(),
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => (colName === "Companies" ? { doc: docMock } : { doc: vi.fn() })),
    });
  });

  it("대리인 목록 조회에 그 문서 포함 및 proxy_for_current_step: true 부착", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: proxyUid,
      userData: { company_code, is_approved: true, rank: "사원", role: "staff" },
    });

    delegationDocs = [{
      id: "del_1",
      data: { proxy_uid: proxyUid, delegator_uid: delegatorUid, start_date: today, end_date: today, status: "ACTIVE" },
    }];

    approvDocs = [{
      id: "doc_manager_pending",
      data: {
        title: "부장 결재 대기 건", status: "PENDING", current_step_index: 0,
        approval_line: [{ uid: delegatorUid, status: "PENDING" }], created_at: 1700000000000,
      },
    }];

    const req = new NextRequest(`http://localhost/api/approval/docs?month=${today.slice(0, 7)}`);
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.docs).toHaveLength(1);
    expect(json.docs[0].id).toBe("doc_manager_pending");
    expect(json.docs[0].proxy_for_current_step).toBe(true);
  });

  it("위임 없는 사용자는 해당 문서가 조회되지 않고 기존 결과 그대로 유지", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: "other_staff_uid",
      userData: { company_code, is_approved: true, rank: "사원", role: "staff" },
    });

    delegationDocs = [];
    approvDocs = [{
      id: "doc_manager_pending",
      data: {
        title: "부장 결재 대기 건", status: "PENDING", current_step_index: 0,
        approval_line: [{ uid: delegatorUid, status: "PENDING" }], created_at: 1700000000000,
      },
    }];

    const req = new NextRequest(`http://localhost/api/approval/docs?month=${today.slice(0, 7)}`);
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.docs).toHaveLength(0);
  });

  it("본인이 직접 볼 수 있는 일반 문서에는 proxy_for_current_step 키가 없음", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: proxyUid,
      userData: { company_code, is_approved: true, rank: "사원", role: "staff" },
    });

    delegationDocs = [{
      id: "del_1",
      data: { proxy_uid: proxyUid, delegator_uid: delegatorUid, start_date: today, end_date: today, status: "ACTIVE" },
    }];

    approvDocs = [{
      id: "doc_my_draft",
      data: {
        title: "내 기안 문서", requester_uid: proxyUid, status: "PENDING",
        current_step_index: 0, approval_line: [{ uid: "some_approver", status: "PENDING" }], created_at: 1700000000000,
      },
    }];

    const req = new NextRequest(`http://localhost/api/approval/docs?month=${today.slice(0, 7)}`);
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.docs).toHaveLength(1);
    expect(json.docs[0].id).toBe("doc_my_draft");
    expect("proxy_for_current_step" in json.docs[0]).toBe(false);
  });
});
