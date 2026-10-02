import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createMockExcelFile, createMockExcelFileWithSheets } from "./route.test-utils";
import { MAX_ROWS, MAX_SHEETS } from "@/lib/excelValidation";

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

function makeReq(formData: FormData) {
  return new NextRequest("http://localhost/api/inventory/excel-import", {
    method: "POST",
    body: formData,
  });
}

describe("POST /api/inventory/excel-import - Auth & Validation Guards", () => {
  let mockDb: any;
  let mockBatch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockBatch = { set: vi.fn(), update: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue({
            doc: vi.fn().mockReturnValue({
              collection: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({ docs: [] }),
                doc: vi.fn().mockReturnValue({ id: "new-item-id" }),
              }),
            }),
          }),
        }),
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it("401 반환: 미인증 사용자 요청", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });
    const res = await POST(makeReq(new FormData()));
    expect(res.status).toBe(401);
  });

  it("403 반환: 창고 관리 권한 없음", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "staff" },
    });
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(makeReq(new FormData()));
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
    formData.append("file", await createMockExcelFile([{ 자재명: "부품A", 수량: 10 }]));
    const res = await POST(makeReq(formData));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("listId");
  });

  it("400 반환: 엑셀 확장자가 아닐 때", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "admin" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    const formData = new FormData();
    formData.append("file", new File(["test"], "test.txt", { type: "text/plain" }));
    formData.append("listId", "list-1");
    const res = await POST(makeReq(formData));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("지원하지 않는 파일 형식");
  });

  it("400 반환: magic bytes가 올바르지 않은 위조/손상 파일", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "admin" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    const fakeBuffer = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04]);
    const file = new File([fakeBuffer], "fake.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const formData = new FormData();
    formData.append("file", file);
    formData.append("listId", "list-1");
    const res = await POST(makeReq(formData));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("시그니처");
  });

  it("400 반환: 시트 개수가 MAX_SHEETS를 초과할 때", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "admin" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    const formData = new FormData();
    formData.append("file", await createMockExcelFileWithSheets(MAX_SHEETS + 1));
    formData.append("listId", "list-1");
    const res = await POST(makeReq(formData));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("과도한 시트 개수");
  });

  // 10,001행 워크북을 ExcelJS로 실제 직렬화하느라 단독 ~5s. 하네스 8게이트 병렬 실행 시 CPU 경합으로 기본 5s를 넘겨 플레이크 → 여유를 둔다(2026-09-02).
  it("400 반환: 행 수가 MAX_ROWS를 초과할 때", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "COMP_1", role: "admin" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    const rows = Array.from({ length: MAX_ROWS + 1 }, (_, i) => ({ 자재명: `자재_${i}`, 수량: 1 }));
    const formData = new FormData();
    formData.append("file", await createMockExcelFile(rows));
    formData.append("listId", "list-1");
    const res = await POST(makeReq(formData));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("최대 행 수");
  }, 30_000);
});
