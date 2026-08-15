import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock("@/utils/permissions", () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    serverTimestamp: () => "MOCK_SERVER_TIMESTAMP",
  },
}));

import { POST } from "./route";

describe("POST /api/dashboard/excel-upload", () => {
  let mockDb: any;
  let mockBatch: any;
  let mockHashGet: any;
  let mockHashSet: any;
  let mockAuditSet: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockBatch = {
      set: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };

    mockHashGet = vi.fn().mockResolvedValue({ exists: false });
    mockHashSet = vi.fn().mockResolvedValue(undefined);
    mockAuditSet = vi.fn().mockResolvedValue(undefined);

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn().mockImplementation((colName: string) => {
        return {
          doc: vi.fn().mockImplementation((docId?: string) => {
            return {
              id: docId || "mock-doc-id",
              get: mockHashGet,
              set: mockHashSet,
              collection: vi.fn().mockImplementation((subColName: string) => {
                return {
                  doc: vi.fn().mockImplementation((subDocId?: string) => {
                    return {
                      id: subDocId || "mock-subdoc-id",
                      get: mockHashGet,
                      set: subColName === "AuditLogs" ? mockAuditSet : mockHashSet,
                    };
                  }),
                };
              }),
            };
          }),
        };
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it("401 반환: 미인증 사용자 요청", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });

    const req = new NextRequest("http://localhost/api/dashboard/excel-upload", {
      method: "POST",
      body: JSON.stringify({
        fileName: "items.xlsx",
        detectedType: "items",
        data: [{ 자재명: "볼트", 수량: 10 }],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("403 반환: 권한 없는 사용자 요청 (canManageWarehouse 없음)", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "staff" },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest("http://localhost/api/dashboard/excel-upload", {
      method: "POST",
      body: JSON.stringify({
        fileName: "items.xlsx",
        detectedType: "items",
        data: [{ 자재명: "볼트", 수량: 10 }],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith("user-1", "comp-1", "canManageWarehouse", mockDb);
  });

  it("400 반환: 일반전표(entries) 차대변 불일치 행 존재 시", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "master" },
    });

    const req = new NextRequest("http://localhost/api/dashboard/excel-upload", {
      method: "POST",
      body: JSON.stringify({
        fileName: "journals.xlsx",
        detectedType: "entries",
        data: [
          { 적요: "식대 지출", 차변: 50000, 대변: 40000 },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("차변과 대변 금액이 일치하지 않는");
  });

  it("409 반환: 1분 이내 동일 파일 중복 업로드 감지 시", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "admin" },
    });
    mockHashGet.mockResolvedValue({ exists: true });

    const req = new NextRequest("http://localhost/api/dashboard/excel-upload", {
      method: "POST",
      body: JSON.stringify({
        fileName: "items.xlsx",
        detectedType: "items",
        data: [{ 자재명: "너트", 수량: 20 }],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain("중복 감지");
  });

  it("200 성공: 자재 대장 정상 일괄 업로드", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "staff", name: "홍길동" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockHashGet.mockResolvedValue({ exists: false });

    const req = new NextRequest("http://localhost/api/dashboard/excel-upload", {
      method: "POST",
      body: JSON.stringify({
        fileName: "items.xlsx",
        detectedType: "items",
        data: [
          { 자재명: "원자재A", 규격: "10x10", 현재고: 100, 안전재고: 20, 단위: "EA" },
          { 자재명: "원자재B", 규격: "20x20", 현재고: 50, 안전재고: 10, 단위: "BOX" },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.count).toBe(2);
    expect(mockBatch.commit).toHaveBeenCalled();
  });

  it("200 성공: 일반전표 차대변 일치 정상 일괄 업로드", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "master", name: "대표이사" },
    });
    mockHashGet.mockResolvedValue({ exists: false });

    const req = new NextRequest("http://localhost/api/dashboard/excel-upload", {
      method: "POST",
      body: JSON.stringify({
        fileName: "journals.xlsx",
        detectedType: "entries",
        data: [
          { 날짜: "2026-08-16", 적요: "사무용품 구입", 차변: 30000, 대변: 30000, 계정코드: "830" },
        ],
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.count).toBe(1);
    expect(mockBatch.commit).toHaveBeenCalled();
  });
});
