import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleAuditInventory, handleCfoResolveAudit } from "./inventory-audits";

let docStore: Map<string, Record<string, unknown>>;
let writes: Array<{ ref: { path: string }; data: Record<string, unknown> }>;
let companyRef: unknown;
let adminDb: unknown;

beforeEach(() => {
  vi.clearAllMocks();
  docStore = new Map();
  writes = [];

  const createDocRef = (path: string, id: string) => ({
    id,
    path,
    get: vi.fn(async () => {
      const data = docStore.get(path);
      return { exists: data !== undefined, data: () => data };
    }),
    collection: (subCol: string) => ({
      doc: (subId?: string) => {
        const sid = subId || "mock-id";
        return createDocRef(`${path}/${subCol}/${sid}`, sid);
      },
    }),
  });

  companyRef = {
    collection: (colName: string) => ({
      doc: (docId?: string) => {
        const id = docId || "mock-draft-1";
        return createDocRef(`${colName}/${id}`, id);
      },
    }),
  };

  adminDb = {
    runTransaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const transaction = {
        get: vi.fn(async (ref: { get: () => Promise<unknown> }) => ref.get()),
        set: vi.fn((ref: { path: string }, data: Record<string, unknown>) => {
          writes.push({ ref, data });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
        update: vi.fn((ref: { path: string }, data: Record<string, unknown>) => {
          writes.push({ ref, data });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
      };
      return await cb(transaction);
    }),
  };
});

describe("inventory-audits list_id isolation", () => {
  it("① list_id 없는 item → 400 + 트랜잭션 쓰기 0회", async () => {
    const context = {
      payload: {
        auditData: { title: "실사" },
        items: [{ item_id: "A", physical_qty: 5 }],
      },
      companyRef,
      adminDb,
      uid: "user-1",
      company_code: "C1",
    };

    const res = await handleAuditInventory(context as unknown as Parameters<typeof handleAuditInventory>[0]);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("유효하지 않은 품목 또는 실사 수량입니다.");
    expect(writes).toHaveLength(0);
  });

  it("② 정상 → Companies/C1/Lists/L1/Items/A 에 quantity·status 갱신", async () => {
    docStore.set("Lists/L1/Items/A", { quantity: 10, safety_stock: 10, price: 1000 });
    const context = {
      payload: {
        auditData: { title: "정상실사" },
        items: [{ item_id: "A", list_id: "L1", physical_qty: 7 }],
      },
      companyRef,
      adminDb,
      uid: "user-1",
      company_code: "C1",
    };

    const res = await handleAuditInventory(context as unknown as Parameters<typeof handleAuditInventory>[0]);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("COMPLETED");

    const item = docStore.get("Lists/L1/Items/A");
    expect(item).toBeDefined();
    expect(item?.quantity).toBe(7);
    expect(item?.status).toBe("부족");
    expect(writes.some(w => w.ref.path === "Lists/L1/Items/A")).toBe(true);
  });

  it("③ 옛 초안(list_id 없음) CFO 승인 → 409 AUDIT_DRAFT_OUTDATED + 쓰기 0회", async () => {
    docStore.set("InventoryAuditDrafts/draft-old", {
      status: "PENDING_CFO",
      items: [{ item_id: "A", system_qty: 10, physical_qty: 2 }],
    });
    docStore.set("Lists/L1/Items/A", { quantity: 10 });

    const context = {
      payload: { draftId: "draft-old" },
      companyRef,
      adminDb,
      uid: "cfo-1",
      company_code: "C1",
    };

    let thrownError: unknown;
    try {
      await handleCfoResolveAudit(context as unknown as Parameters<typeof handleCfoResolveAudit>[0]);
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeDefined();
    const e = thrownError as { status: number; message: string; error?: string };
    expect(e.status).toBe(409);
    expect(e.message).toContain("AUDIT_DRAFT_OUTDATED");
    expect(writes).toHaveLength(0);
  });
});
