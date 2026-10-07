import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUploadRequest } from "./route.test-utils";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(),
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("@/lib/firebase-admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/utils/permissions", () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "MOCK_SERVER_TIMESTAMP" },
}));

import { POST } from "./route";

describe("POST /api/dashboard/excel-upload - branch_uid 격리 (BR-D2)", () => {
  let batchSets: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    batchSets = [];
    mocks.checkWritePermission.mockResolvedValue(true);
    const mockBatch = {
      set: vi.fn((ref: any, data: any) => batchSets.push({ ref, data })),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    const mockDb = {
      batch: vi.fn(() => mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn((docId?: string) => ({
          id: docId || "mock-doc-id",
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn().mockResolvedValue(undefined),
          collection: vi.fn((sub: string) => {
            if (sub === "Accounts") {
              return {
                get: vi.fn().mockResolvedValue({
                  forEach: (cb: any) => {
                    cb({ id: "108", data: () => ({ code: "108", active: true }) });
                    cb({ id: "401", data: () => ({ code: "401", active: true }) });
                    cb({ id: "135", data: () => ({ code: "135", active: true }) });
                  },
                }),
              };
            }
            return {
              doc: vi.fn((subId?: string) => ({
                id: subId || "mock-subdoc-id", get: vi.fn().mockResolvedValue({ exists: false }), set: vi.fn().mockResolvedValue(undefined),
              })),
            };
          }),
        })),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  const validEntriesData = [
    { "전표일자": "2026-10-01", "적요": "매출", "계정코드": "108", "차변": 100000, "대변": 0 },
    { "전표일자": "2026-10-01", "적요": "매출", "계정코드": "401", "차변": 0, "대변": 100000 },
  ];

  it("(a) 작성자 userData branch_uid B1 → JournalEntries.branch_uid B1", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: "user-1", userData: { company_code: "COMP_A", branch_uid: "B1", role: "admin" },
    });
    const req = createUploadRequest({ fileName: "j.xlsx", detectedType: "entries", data: validEntriesData });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const j = batchSets.find((s) => s.data.source === "EXCEL_UPLOAD");
    expect(j?.data.branch_uid).toBe("B1");
  });

  it("(b) 작성자 지점 없음 → JournalEntries.branch_uid HQ", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: "user-1", userData: { company_code: "COMP_A", role: "admin" },
    });
    const req = createUploadRequest({ fileName: "j.xlsx", detectedType: "entries", data: validEntriesData });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const j = batchSets.find((s) => s.data.source === "EXCEL_UPLOAD");
    expect(j?.data.branch_uid).toBe("HQ");
  });

  it("(c) row 데이터에 임의의 branch_uid 가 있어도 actor 지점 유지", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: "user-1", userData: { company_code: "COMP_A", branch_uid: "B1", role: "admin" },
    });
    const forged = validEntriesData.map((d) => ({ ...d, branch_uid: "FORGED_BRANCH" }));
    const req = createUploadRequest({ fileName: "j.xlsx", detectedType: "entries", data: forged });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const j = batchSets.find((s) => s.data.source === "EXCEL_UPLOAD");
    expect(j?.data.branch_uid).toBe("B1");
  });

  it("(f) 차대변 불일치 시 거절 및 쓰기 0", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: "user-1", userData: { company_code: "COMP_A", branch_uid: "B1", role: "admin" },
    });
    const unbalanced = [
      { "전표일자": "2026-10-01", "적요": "불일치", "계정코드": "108", "차변": 100000, "대변": 0 },
    ];
    const req = createUploadRequest({ fileName: "j.xlsx", detectedType: "entries", data: unbalanced });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(batchSets).toHaveLength(0);
  });

  it("필드 보존 확인: 맨 끝에 branch_uid 위치", async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: "user-1", userData: { company_code: "COMP_A", branch_uid: "B1", role: "admin" },
    });
    const req = createUploadRequest({ fileName: "j.xlsx", detectedType: "entries", data: validEntriesData });
    await POST(req);
    const data = batchSets.find((s) => s.data.source === "EXCEL_UPLOAD")?.data;
    expect(data).toMatchObject({ type: "MANUAL", source: "EXCEL_UPLOAD", total_amount: 100000, branch_uid: "B1" });
    const keys = Object.keys(data || {});
    expect(keys[keys.length - 1]).toBe("branch_uid");
  });
});
