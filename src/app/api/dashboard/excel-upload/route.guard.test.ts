import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUploadRequest } from "./route.test-utils";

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

describe("POST /api/dashboard/excel-upload - Guards & Error Handling", () => {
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
      collection: vi.fn().mockImplementation(() => ({
        doc: vi.fn().mockImplementation((docId?: string) => ({
          id: docId || "mock-doc-id",
          get: mockHashGet,
          set: mockHashSet,
          collection: vi.fn().mockImplementation((subColName: string) => ({
            doc: vi.fn().mockImplementation((subDocId?: string) => ({
              id: subDocId || "mock-subdoc-id",
              get: mockHashGet,
              set: subColName === "AuditLogs" ? mockAuditSet : mockHashSet,
            })),
          })),
        })),
      })),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it("401 반환: 미인증 사용자 요청", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });

    const req = createUploadRequest({
      fileName: "items.xlsx",
      detectedType: "items",
      data: [{ 자재명: "볼트", 수량: 10 }],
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

    const req = createUploadRequest({
      fileName: "items.xlsx",
      detectedType: "items",
      data: [{ 자재명: "볼트", 수량: 10 }],
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith("user-1", "comp-1", "canManageWarehouse", mockDb);
  });

  it("400 반환: 일반전표(entries) 차대변 불일치 시 오류 목록 반환 및 쓰기 0", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "master" },
    });

    const req = createUploadRequest({
      fileName: "journals.xlsx",
      detectedType: "entries",
      data: [
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "식대 지출", 차변: 50000, 대변: 0, 계정코드: "811" },
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "식대 지출", 차변: 0, 대변: 40000, 계정코드: "103" },
      ],
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.errors).toBeDefined();
    expect(data.errors.length).toBeGreaterThan(0);
    expect(mockBatch.commit).not.toHaveBeenCalled();
  });

  it("400 반환: 옛 단일 줄 차=대 형식 → 400 오류 목록 및 쓰기 0", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "master" },
    });

    const req = createUploadRequest({
      fileName: "journals.xlsx",
      detectedType: "entries",
      data: [
        { 날짜: "2026-08-16", 적요: "사무용품 구입", 차변: 30000, 대변: 30000, 계정코드: "830" },
      ],
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.errors).toBeDefined();
    expect(data.errors.length).toBeGreaterThan(0);
    expect(data.errors[0].reason).toContain("한 줄은 차변 또는 대변 중 하나만");
    expect(mockBatch.commit).not.toHaveBeenCalled();
  });

  it("400 반환: 알 수 없는 계정 포함 시 → 400 오류 목록 및 쓰기 0", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "master" },
    });

    const req = createUploadRequest({
      fileName: "journals.xlsx",
      detectedType: "entries",
      data: [
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "불명 지출", 차변: 30000, 대변: 0, 계정과목: "존재하지않는외계과목" },
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "불명 지출", 차변: 0, 대변: 30000, 계정코드: "103" },
      ],
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.errors).toBeDefined();
    expect(data.errors[0].reason).toContain("알 수 없는 계정");
    expect(mockBatch.commit).not.toHaveBeenCalled();
  });

  it("409 반환: 1분 이내 동일 파일 중복 업로드 감지 시", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "admin" },
    });
    mockHashGet.mockResolvedValue({ exists: true });

    const req = createUploadRequest({
      fileName: "items.xlsx",
      detectedType: "items",
      data: [{ 자재명: "너트", 수량: 20 }],
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain("중복 감지");
  });
});
