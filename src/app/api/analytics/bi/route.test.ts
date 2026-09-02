import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/utils/permissions", () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from "./route";

describe("POST /api/analytics/bi", () => {
  let mockDb: any;
  let mockSet: any;
  let mockDoc: any;
  let mockCollection: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSet = vi.fn().mockResolvedValue(undefined);
    mockDoc = vi.fn().mockReturnValue({ set: mockSet });
    mockCollection = vi.fn().mockReturnValue({ doc: mockDoc });

    mockDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: mockCollection,
        }),
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  function makeReq(body: any) {
    return new NextRequest("http://localhost/api/analytics/bi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("1. 미인증: verifyUser 실패 시 401 반환 및 set 미호출", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });

    const req = makeReq({
      // eslint-disable-next-line no-restricted-syntax -- 위장 페이로드 재현
      companyCode: "VICTIM",
      action: "DISPATCH_PURCHASE_RECOMMENDATION",
      payload: { itemCode: "ITEM-001", recommendedQty: 10, leadTimeDays: 3 },
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("2. 테넌트 위장: 인증 회사 A, body companyCode B -> 403 TENANT_MISMATCH 및 set 미호출", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMPANY_A", role: "staff" },
    });

    const req = makeReq({
      // eslint-disable-next-line no-restricted-syntax -- 위장 페이로드 재현
      companyCode: "COMPANY_B",
      action: "DISPATCH_PURCHASE_RECOMMENDATION",
      payload: { itemCode: "ITEM-001", recommendedQty: 10, leadTimeDays: 3 },
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe("TENANT_MISMATCH");
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("3. 권한 없음: 인증 OK, checkWritePermission false -> 403 Forbidden 및 set 미호출", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMPANY_A", role: "staff" },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = makeReq({
      action: "DISPATCH_PURCHASE_RECOMMENDATION",
      payload: { itemCode: "ITEM-001", recommendedQty: 10, leadTimeDays: 3 },
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe("Forbidden");
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      "user-1",
      "COMPANY_A",
      "canManageWarehouse",
      mockDb
    );
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("4. 정상: 인증 회사 A, body에 companyCode 없음, 권한 true -> 200 및 PurchaseRecommendationQueue set 호출 (created_by === uid)", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-123",
      userData: { company_code: "COMPANY_A", role: "staff" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = makeReq({
      action: "DISPATCH_PURCHASE_RECOMMENDATION",
      payload: { itemCode: "ITEM-999", recommendedQty: 50, leadTimeDays: 5 },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      "user-123",
      "COMPANY_A",
      "canManageWarehouse",
      mockDb
    );
    expect(mockDb.collection).toHaveBeenCalledWith("Companies");
    expect(mockDb.collection().doc).toHaveBeenCalledWith("COMPANY_A");
    expect(mockCollection).toHaveBeenCalledWith("PurchaseRecommendationQueue");
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        item_code: "ITEM-999",
        recommended_qty: 50,
        lead_time_days: 5,
        status: "RECOMMENDED",
        created_by: "user-123",
      })
    );
  });

  it("5. 잘못된 payload: recommendedQty: -1 -> 400 반환", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-123",
      userData: { company_code: "COMPANY_A", role: "staff" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = makeReq({
      action: "DISPATCH_PURCHASE_RECOMMENDATION",
      payload: { itemCode: "ITEM-001", recommendedQty: -1, leadTimeDays: 3 },
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });

  it("6. 알 수 없는 action -> 400 반환", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-123",
      userData: { company_code: "COMPANY_A", role: "staff" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = makeReq({
      action: "UNKNOWN_ACTION",
      payload: { itemCode: "ITEM-001", recommendedQty: 10, leadTimeDays: 3 },
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });
});
