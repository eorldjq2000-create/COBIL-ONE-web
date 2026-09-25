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

describe("POST /api/dashboard/excel-upload - Success Cases", () => {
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

  it("200 성공: 자재 대장 정상 일괄 업로드", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "staff", name: "홍길동" },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mockHashGet.mockResolvedValue({ exists: false });

    const req = createUploadRequest({
      fileName: "items.xlsx",
      detectedType: "items",
      data: [
        { 자재명: "원자재A", 규격: "10x10", 현재고: 100, 안전재고: 20, 단위: "EA" },
        { 자재명: "원자재B", 규격: "20x20", 현재고: 50, 안전재고: 10, 단위: "BOX" },
      ],
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.count).toBe(2);
    expect(mockBatch.commit).toHaveBeenCalled();
  });

  it("200 성공: 일반전표 차대변 일치 정상 일괄 업로드 (여러 줄 한 전표 저장, DRAFT, lines)", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "master", name: "대표이사" },
    });
    mockHashGet.mockResolvedValue({ exists: false });

    const req = createUploadRequest({
      fileName: "journals.xlsx",
      detectedType: "entries",
      data: [
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "사무용품 구입", 차변: 30000, 대변: 0, 계정코드: "830" },
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "사무용품 구입", 차변: 0, 대변: 30000, 계정코드: "103" },
      ],
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.count).toBe(1);
    expect(mockBatch.commit).toHaveBeenCalled();

    // 저장된 전표 payload 단언
    expect(mockBatch.set).toHaveBeenCalledTimes(1);
    const savedPayload = mockBatch.set.mock.calls[0][1];
    expect(savedPayload.status).toBe("DRAFT");
    expect(savedPayload.type).toBe("MANUAL");
    expect(savedPayload.source).toBe("EXCEL_UPLOAD");
    expect(savedPayload.total_amount).toBe(30000);
    expect(savedPayload.lines).toHaveLength(2);
    expect(savedPayload.lines[0].account_code).toBe("830");
    expect(savedPayload.lines[0].debit).toBe(30000);
    expect(savedPayload.lines[1].account_code).toBe("103");
    expect(savedPayload.lines[1].credit).toBe(30000);
  });

  it("200 성공: IMMEDIATE 모드에서는 전표가 POSTED 상태로 저장", async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: "user-1",
      userData: { company_code: "comp-1", role: "master", name: "대표이사" },
    });

    const mockAccountingGet = vi.fn().mockImplementation((subColName: string, subDocId: string) => {
      if (subColName === "config" && subDocId === "accounting") {
        return Promise.resolve({ exists: true, data: () => ({ posting_mode: "IMMEDIATE" }) });
      }
      return mockHashGet();
    });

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
              get: () => mockAccountingGet(subColName, subDocId || ""),
              set: subColName === "AuditLogs" ? mockAuditSet : mockHashSet,
            })),
          })),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);

    const req = createUploadRequest({
      fileName: "journals-immediate.xlsx",
      detectedType: "entries",
      data: [
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "사무용품 구입", 차변: 30000, 대변: 0, 계정코드: "830" },
        { 날짜: "2026-08-16", 전표번호: "1", 적요: "사무용품 구입", 차변: 0, 대변: 30000, 계정코드: "103" },
      ],
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockBatch.set).toHaveBeenCalledTimes(1);
    const savedPayload = mockBatch.set.mock.calls[0][1];
    expect(savedPayload.status).toBe("POSTED");
  });
});
