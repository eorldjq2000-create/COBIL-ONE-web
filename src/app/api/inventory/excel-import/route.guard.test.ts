import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createMockExcelFile } from "./route.test-utils";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/utils/permissions", () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "MOCK_SERVER_TIMESTAMP" },
}));

import { POST } from "./route";

describe("POST /api/inventory/excel-import - Auth & Validation Guards", () => {
  let mockDb: any;
  let mockBatch: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockBatch = {
      set: vi.fn(),
      update: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn().mockImplementation(() => ({
        doc: vi.fn().mockImplementation((docId?: string) => ({
          id: docId || "doc-id",
          collection: vi.fn().mockImplementation(() => ({
            doc: vi.fn().mockImplementation(() => ({
              collection: vi.fn().mockImplementation(() => ({
                get: vi.fn().mockResolvedValue({ docs: [] }),
                doc: vi.fn().mockImplementation((subId?: string) => ({
                  id: subId || "new-item-id",
                })),
              })),
            })),
          })),
        })),
      })),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it("401 반환: 미인증 사용자 요청", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });

    const formData = new FormData();
    const req = new NextRequest("http://localhost/api/inventory/excel-import", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("403 반환: 창고 관리 권한 없음", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "staff" },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const formData = new FormData();
    const req = new NextRequest("http://localhost/api/inventory/excel-import", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith("user-1", "COMP_1", "canManageWarehouse", mockDb);
  });

  it("400 반환: listId 누락 시", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "admin" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const formData = new FormData();
    const file = createMockExcelFile([{ 자재명: "부품A", 수량: 10 }]);
    formData.append("file", file);

    const req = new NextRequest("http://localhost/api/inventory/excel-import", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("listId");
  });

  it("400 반환: 엑셀 확장자가 아닐 때", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "admin" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const formData = new FormData();
    const file = new File(["test text"], "test.txt", { type: "text/plain" });
    formData.append("file", file);
    formData.append("listId", "list-1");

    const req = new NextRequest("http://localhost/api/inventory/excel-import", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("엑셀 파일");
  });
});
