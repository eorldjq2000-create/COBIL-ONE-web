import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GET as archiveGET } from "./worm-log-archive/route";
import { GET as purgeGET } from "./worm-log-purge/route";
import { NextResponse } from "next/server";

// Mock firebase-admin
const mockBatchSet = vi.fn();
const mockBatchDelete = vi.fn();
const mockBatchCommit = vi.fn().mockResolvedValue(undefined);

const mockBatch = vi.fn().mockReturnValue({
  set: mockBatchSet,
  delete: mockBatchDelete,
  commit: mockBatchCommit,
});

const mockGetAuditLogs = vi.fn();
const mockGetArchive = vi.fn();

const mockCollection = vi.fn((colName: string) => {
  if (colName === "Companies") {
    return {
      get: vi.fn().mockResolvedValue({
        docs: [{ id: "TEST_COMPANY" }],
      }),
      doc: vi.fn().mockReturnValue({
        collection: (subCol: string) => {
          if (subCol === "AuditLogs") {
            return {
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  get: mockGetAuditLogs,
                }),
              }),
            };
          }
          if (subCol === "AuditLogsArchive") {
            return {
              doc: vi.fn((id: string) => ({ id, ref: `archiveDocRef_${id}` })),
              where: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({
                  get: mockGetArchive,
                }),
              }),
            };
          }
          return {};
        },
      }),
    };
  }
  return {};
});

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: () => ({
    collection: mockCollection,
    batch: mockBatch,
  }),
}));

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    serverTimestamp: () => "MOCK_TIMESTAMP",
  },
}));

describe("WORM Audit Log Archive and Purge Cron Routes", () => {
  const originalEnv = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test_cron_secret";
  });

  afterEach(() => {
    process.env.CRON_SECRET = originalEnv;
  });

  describe("worm-log-archive", () => {
    it("should return 401 if CRON_SECRET is not configured", async () => {
      delete process.env.CRON_SECRET;
      const req = new Request("http://localhost/api/cron/worm-log-archive", {
        headers: { authorization: "Bearer test_cron_secret" },
      });
      const res = await archiveGET(req);
      expect(res.status).toBe(401);
    });

    it("should return 401 if CRON_SECRET is invalid", async () => {
      const req = new Request("http://localhost/api/cron/worm-log-archive", {
        headers: { authorization: "Bearer wrong_secret" },
      });
      const res = await archiveGET(req);
      expect(res.status).toBe(401);
    });

    it("should archive logs older than 5 years", async () => {
      mockGetAuditLogs.mockResolvedValueOnce({
        empty: false,
        size: 2,
        docs: [
          { id: "log1", ref: "ref1", data: () => ({ action: "CREATE", user: "user1" }) },
          { id: "log2", ref: "ref2", data: () => ({ action: "UPDATE", user: "user2" }) },
        ],
      }).mockResolvedValueOnce({
        empty: true,
        size: 0,
        docs: [],
      });

      const req = new Request("http://localhost/api/cron/worm-log-archive", {
        headers: { authorization: "Bearer test_cron_secret" },
      });

      const res = await archiveGET(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.archivedCount).toBe(2);
      expect(mockBatchSet).toHaveBeenCalledTimes(2);
      expect(mockBatchDelete).toHaveBeenCalledTimes(2);
      expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    });
  });

  describe("worm-log-purge", () => {
    it("should return 401 if CRON_SECRET is not configured", async () => {
      delete process.env.CRON_SECRET;
      const req = new Request("http://localhost/api/cron/worm-log-purge", {
        headers: { authorization: "Bearer test_cron_secret" },
      });
      const res = await purgeGET(req);
      expect(res.status).toBe(401);
    });

    it("should return 401 if CRON_SECRET is invalid", async () => {
      const req = new Request("http://localhost/api/cron/worm-log-purge", {
        headers: { authorization: "Bearer wrong_secret" },
      });
      const res = await purgeGET(req);
      expect(res.status).toBe(401);
    });

    it("should purge archived logs older than 10 years and log summary", async () => {
      mockGetArchive.mockResolvedValueOnce({
        empty: false,
        size: 1,
        docs: [
          { id: "archivedLog1", ref: "archiveRef1", data: () => ({ action: "DELETE" }) },
        ],
      }).mockResolvedValueOnce({
        empty: true,
        size: 0,
        docs: [],
      });

      const consoleSpy = vi.spyOn(console, "log");

      const req = new Request("http://localhost/api/cron/worm-log-purge", {
        headers: { authorization: "Bearer test_cron_secret" },
      });

      const res = await purgeGET(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.purgedCount).toBe(1);
      expect(mockBatchDelete).toHaveBeenCalledTimes(1);
      expect(mockBatchCommit).toHaveBeenCalledTimes(1);
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("[WORM Purge]")
      );
    });
  });
});
