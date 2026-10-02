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
  Timestamp: { now: () => "MOCK_SERVER_TIMESTAMP" },
}));

import { POST } from "./route";

describe("POST /api/inventory/excel-import - Success Cases", () => {
  let mockDb: any;
  let mockBatch: any;
  let mockExistingDocs: any[];

  beforeEach(() => {
    vi.clearAllMocks();

    mockBatch = {
      set: vi.fn(),
      update: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };

    mockExistingDocs = [];

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn().mockImplementation(() => ({
        doc: vi.fn().mockImplementation((docId?: string) => ({
          id: docId || "doc-id",
          collection: vi.fn().mockImplementation(() => ({
            doc: vi.fn().mockImplementation(() => ({
              collection: vi.fn().mockImplementation(() => ({
                get: vi.fn().mockResolvedValue({
                  docs: mockExistingDocs,
                }),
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

  it("200 성공: 신규 아이템 생성 및 기존 아이템 수량 합산", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "admin" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    // 기존 데이터 세팅 (자재명: 기존자재, SKU: SKU-001, 수량: 50, 안전재고: 10)
    mockExistingDocs = [
      {
        id: "existing-doc-1",
        data: () => ({
          item_name: "기존자재",
          sku_code: "SKU-001",
          quantity: 50,
          safety_stock: 10,
        }),
      },
    ];

    // 엑셀 데이터: 1개는 기존 일치(기존자재 + 30), 1개는 신규(신규자재 20개)
    const excelRows = [
      {
        자재명: "기존자재",
        "바코드(SKU)": "SKU-001",
        수량: 30,
        안전재고: 15,
        단가: 1000,
      },
      {
        자재명: "신규자재",
        "바코드(SKU)": "SKU-002",
        수량: 20,
        안전재고: 5,
        단가: 2000,
        단위: "BOX",
      },
    ];

    const file = await createMockExcelFile(excelRows);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("listId", "list-123");
    formData.append("folderId", "folder-abc");
    formData.append("folderType", "GENERAL");

    const req = new NextRequest("http://localhost/api/inventory/excel-import", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.countNew).toBe(1);
    expect(data.countUpdate).toBe(1);
    expect(data.totalProcessed).toBe(2);

    // update 검증 (50 + 30 = 80)
    expect(mockBatch.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: "existing-doc-1" }),
      expect.objectContaining({
        quantity: 80,
        safety_stock: 15,
        status: "정상",
        price: 1000,
      })
    );

    // set 검증
    expect(mockBatch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: "COMP_1",
        folder_id: "folder-abc",
        item_name: "신규자재",
        sku_code: "SKU-002",
        quantity: 20,
        unit: "BOX",
        safety_stock: 5,
        price: 2000,
        status: "정상",
      })
    );

    expect(mockBatch.commit).toHaveBeenCalled();
  });
});
