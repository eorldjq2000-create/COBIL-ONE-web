import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const mockIsAuthorizedCron = vi.fn();
const mockGetPgPoolConnection = vi.fn();
const mockProcessPostgresOutboxRelay = vi.fn();

vi.mock("@/lib/cronAuth", () => ({
  isAuthorizedCron: (req: any) => mockIsAuthorizedCron(req),
}));

vi.mock("@/lib/db/pgConnection", () => ({
  getPgPoolConnection: () => mockGetPgPoolConnection(),
}));

vi.mock("./outboxPostgresRelay", () => ({
  processPostgresOutboxRelay: (...args: any[]) => mockProcessPostgresOutboxRelay(...args),
}));

let mockAdminDb: any;
let bulkWriterCloseMock: any;
let collectionGroupCalls: string[] = [];

vi.mock("@/lib/firebase-admin", () => ({
  getAdminDb: () => mockAdminDb,
}));

import { GET } from "./route";

function setupFirestoreMocks(stage1Throws = false) {
  collectionGroupCalls = [];
  bulkWriterCloseMock = vi.fn(async () => {});

  const bulkWriterMock = {
    onWriteError: vi.fn(),
    update: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
    close: bulkWriterCloseMock,
  };

  mockAdminDb = {
    bulkWriter: vi.fn(() => bulkWriterMock),
    collectionGroup: vi.fn((groupName: string) => {
      collectionGroupCalls.push(groupName);
      return {
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            get: vi.fn(async () => {
              if (stage1Throws && groupName === "InventoryReservations") {
                const err: any = new Error("SENSITIVE_FIRESTORE_INDEX_MISSING_ERROR");
                err.code = 9;
                throw err;
              }
              return { docs: [] };
            }),
          })),
        })),
      };
    }),
  };
}

describe("outboxRelay.stages - 단계별 격리 및 실패 내성 검증", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthorizedCron.mockReturnValue(true);
    mockProcessPostgresOutboxRelay.mockResolvedValue([]);
    mockGetPgPoolConnection.mockReturnValue({
      connect: vi.fn().mockResolvedValue({
        query: vi.fn().mockResolvedValue({ rowCount: 0, rows: [] }),
        release: vi.fn(),
      }),
    });
  });

  it("첫 단계 FAILED_PRECONDITION(code 9) → 2, 3단계 실행, 200, stages[0] code 9, 원문 미노출", async () => {
    setupFirestoreMocks(true);

    const req = new NextRequest("http://localhost:3000/api/cron/outbox-relay");
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.ok).toBe(false);
    expect(json.firestore).toHaveLength(3);
    expect(json.firestore[0]).toMatchObject({
      stage: "inventory_reservations",
      ok: false,
      code: 9,
    });
    expect(json.firestore[1]).toMatchObject({
      stage: "transactional_outbox",
      ok: true,
      count: 0,
    });
    expect(json.firestore[2]).toMatchObject({
      stage: "applications_purge",
      ok: true,
      count: 0,
    });

    expect(collectionGroupCalls).toContain("InventoryReservations");
    expect(collectionGroupCalls).toContain("TransactionalOutbox");
    expect(collectionGroupCalls).toContain("Applications");

    const raw = JSON.stringify(json);
    expect(raw).not.toContain("SENSITIVE_FIRESTORE_INDEX_MISSING_ERROR");
  });

  it("모두 성공 시 → ok: true, HTTP 200", async () => {
    setupFirestoreMocks(false);

    const req = new NextRequest("http://localhost:3000/api/cron/outbox-relay");
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.ok).toBe(true);
    expect(json.success).toBe(true);
    expect(json.firestore).toHaveLength(3);
    expect(json.firestore[0].ok).toBe(true);
    expect(json.firestore[1].ok).toBe(true);
    expect(json.firestore[2].ok).toBe(true);
  });

  it("처리 대상 0건이면 bulkWriter.close() 0회·processedCount 0", async () => {
    setupFirestoreMocks(false);

    const req = new NextRequest("http://localhost:3000/api/cron/outbox-relay");
    const res = await GET(req);
    const json = await res.json();

    expect(bulkWriterCloseMock).toHaveBeenCalledTimes(0);
    expect(json.processedCount).toBe(0);
  });

  it("processFirestoreOutboxRelay 는 숫자를 돌려주고 넘긴 배열에 단계 3개를 채운다", async () => {
    setupFirestoreMocks(true);
    const { processFirestoreOutboxRelay } = await import("./outboxFirestoreRelay");
    const stages: any[] = [];

    const n = await processFirestoreOutboxRelay(mockAdminDb, stages);

    expect(n).toBe(0);
    expect(stages.map((s) => s.stage)).toEqual(["inventory_reservations", "transactional_outbox", "applications_purge"]);
    expect(stages[0]).toEqual({ stage: "inventory_reservations", ok: false, code: 9 });
  });
});
