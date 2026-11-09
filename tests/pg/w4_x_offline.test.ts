import { describe, it, expect, vi, beforeEach } from "vitest";
import { executeV2Flush, filterAllowedFields, resolveResourceMapping } from "@/hooks/offline-sync/flushHelpers";
import type { PendingAction } from "@/hooks/offline-sync/types";

vi.mock("@/lib/v2/auth", () => ({
  getAccessToken: vi.fn(async () => "mock-pg-access-token"),
}));

describe("w4_x_offline: PG v2 자원 오프라인 동기화 인터페이스 검증", () => {
  const COMP_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const BRANCH_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("생성(CREATE): POST /api/v2/r/{resource} 호출 및 x-company-id, x-branch-id, Idempotency-Key 주입", async () => {
    let capturedUrl = "";
    let capturedMethod = "";
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: any = null;

    global.fetch = vi.fn(async (url: any, init: any) => {
      capturedUrl = String(url);
      capturedMethod = init?.method;
      capturedHeaders = init?.headers || {};
      capturedBody = JSON.parse(init?.body || "{}");
      return {
        ok: true,
        json: async () => ({ id: "pg-created-id-1" }),
      };
    }) as any;

    const action: PendingAction = {
      id: "act-create-1",
      idempotency_key: "idem-key-1",
      type: "CREATE",
      collectionName: "items",
      companyId: COMP_UUID,
      branchId: BRANCH_UUID,
      data: { sku: "SKU-PG-1", name: "PG Item 1", tracking_type: "SERIAL", base_uom_id: "uom-1" },
      timestamp: Date.now(),
    };

    const recordId = await executeV2Flush(action, action.data);

    expect(recordId).toBe("pg-created-id-1");
    expect(capturedUrl).toBe("/api/v2/r/items");
    expect(capturedMethod).toBe("POST");
    expect(capturedHeaders["x-company-id"]).toBe(COMP_UUID);
    expect(capturedHeaders["x-branch-id"]).toBe(BRANCH_UUID);
    expect(capturedHeaders["Idempotency-Key"]).toBe("idem-key-1");
    expect(capturedBody.sku).toBe("SKU-PG-1");
  });

  it("수정(UPDATE): PATCH 호출, row_version 필수 검증 및 허용 필드 필터링", async () => {
    let capturedUrl = "";
    let capturedMethod = "";
    let capturedBody: any = null;

    global.fetch = vi.fn(async (url: any, init: any) => {
      capturedUrl = String(url);
      capturedMethod = init?.method;
      capturedBody = JSON.parse(init?.body || "{}");
      return {
        ok: true,
        json: async () => ({ id: "pg-doc-1" }),
      };
    }) as any;

    const action: PendingAction = {
      id: "act-update-1",
      type: "UPDATE",
      collectionName: "items",
      docId: "item-uuid-1",
      row_version: 3,
      companyId: COMP_UUID,
      data: { name: "Updated Name", tracking_type: "NONE" },
      timestamp: Date.now(),
    };

    const recordId = await executeV2Flush(action, action.data);

    expect(recordId).toBe("pg-doc-1");
    expect(capturedUrl).toBe("/api/v2/r/items/item-uuid-1");
    expect(capturedMethod).toBe("PATCH");
    expect(capturedBody.name).toBe("Updated Name");
    expect(capturedBody.row_version).toBe(3);
  });

  it("row_version 누락 시 UPDATE 호출 차단 및 MISSING_ROW_VERSION 에러 발생", async () => {
    const action: PendingAction = {
      id: "act-no-ver",
      type: "UPDATE",
      collectionName: "items",
      docId: "item-uuid-1",
      companyId: COMP_UUID,
      data: { name: "Invalid" },
      timestamp: Date.now(),
    };

    await expect(executeV2Flush(action, action.data)).rejects.toThrow("MISSING_ROW_VERSION");
  });

  it("409 충돌 발생 시 CONFLICT 에러 throw 및 자동 덮어쓰기 방어", async () => {
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: "CONFLICT", message: "Row version mismatch" } }),
    })) as any;

    const action: PendingAction = {
      id: "act-conflict",
      type: "UPDATE",
      collectionName: "items",
      docId: "item-uuid-1",
      row_version: 1,
      companyId: COMP_UUID,
      data: { name: "Conflict Item" },
      timestamp: Date.now(),
    };

    await expect(executeV2Flush(action, action.data)).rejects.toThrow("Row version mismatch");
  });
});
