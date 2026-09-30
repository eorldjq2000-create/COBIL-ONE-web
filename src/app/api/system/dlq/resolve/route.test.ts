import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  store: new Map<string, Record<string, unknown>>(),
  writes: [] as Array<{ op: string; path: string; data: Record<string, unknown> }>,
}));

vi.mock("@/lib/api-auth", () => ({ verifyUser: mocks.verifyUser }));
vi.mock("firebase-admin/firestore", () => ({ FieldValue: { serverTimestamp: () => "SERVER_TS" } }));
vi.mock("@/lib/firebaseAdmin", () => {
  const ref = (path: string) => ({ path });
  const adminDb = {
    collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }),
    runTransaction: async (fn: (tx: unknown) => unknown) => {
      const staged: typeof mocks.writes = [];
      const tx = {
        get: async (r: { path: string }) => ({ exists: mocks.store.has(r.path), data: () => mocks.store.get(r.path) }),
        update: (r: { path: string }, data: Record<string, unknown>) => staged.push({ op: "update", path: r.path, data }),
        create: (r: { path: string }, data: Record<string, unknown>) => staged.push({ op: "create", path: r.path, data }),
      };
      const out = await fn(tx);
      for (const w of staged) {
        mocks.writes.push(w);
        mocks.store.set(w.path, { ...(mocks.store.get(w.path) || {}), ...w.data });
      }
      return out;
    },
  };
  return { adminDb };
});

import { POST } from "./route";

const user = (company_code: string, role: string, rank: string) =>
  ({ status: 200, uid: "u-" + rank, userData: { company_code, role, rank } });
const call = (body: unknown, key: string | null = "k-1") => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers["Idempotency-Key"] = key;
  return POST(new NextRequest("http://localhost/api/system/dlq/resolve", { method: "POST", headers, body: JSON.stringify(body) }));
};
const dlqWrites = () => mocks.writes.filter((w) => w.path.startsWith("System_DLQ/"));

describe("POST /api/system/dlq/resolve — 해결 표시만", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.writes.length = 0;
    mocks.store.clear();
    mocks.store.set("System_DLQ/d1", { company_code: "COMP-A", resolved: false, payload_data: { x: 1 } });
    mocks.store.set("System_DLQ/d2", { company_code: "COMP-B", resolved: false });
  });

  it("무인증 401 + 쓰기 0회", async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: "Unauthorized" });
    expect((await call({ dlqItemId: "d1" })).status).toBe(401);
    expect(mocks.writes).toHaveLength(0);
  });

  it.each([["staff", "사원"], ["staff", "부장"], ["staff", "이사"], ["admin", "부장"]])("%s·%s 403 + 쓰기 0회", async (role, rank) => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", role, rank));
    expect((await call({ dlqItemId: "d1" })).status).toBe(403);
    expect(mocks.writes).toHaveLength(0);
  });

  it("다른 회사 문서 404 + 쓰기 0회", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "staff", "대표"));
    expect((await call({ dlqItemId: "d2" })).status).toBe(404);
    expect(mocks.writes).toHaveLength(0);
  });

  it("없는 문서 404", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "master", "대표"));
    expect((await call({ dlqItemId: "nope" })).status).toBe(404);
    expect(mocks.writes).toHaveLength(0);
  });

  it("멱등키 헤더 없음 400", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "master", "대표"));
    expect((await call({ dlqItemId: "d1" }, null)).status).toBe(400);
    expect(mocks.writes).toHaveLength(0);
  });

  it("본문에 originalAction(Payrolls 덮어쓰기) 섞으면 400 + Payrolls 쓰기 0회", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "master", "대표"));
    const body = { dlqItemId: "d1", originalAction: { collectionName: "Payrolls", documentId: "p1", data: { amount: 0 } } };
    expect((await call(body)).status).toBe(400);
    expect(mocks.writes).toHaveLength(0);
    expect(mocks.writes.some((w) => w.path.includes("Payrolls"))).toBe(false);
  });

  it("대표 정상 → DLQ update 1회, 키는 resolved·resolved_at·resolved_by 만", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "staff", "대표"));
    const res = await call({ dlqItemId: "d1" });
    expect(res.status).toBe(200);
    expect(dlqWrites()).toHaveLength(1);
    expect(Object.keys(dlqWrites()[0].data).sort()).toEqual(["resolved", "resolved_at", "resolved_by"]);
    expect(dlqWrites()[0].data.resolved).toBe(true);
    expect(mocks.writes.map((w) => w.path).sort()).toEqual(["IdempotencyKeys/k-1", "System_DLQ/d1"]);
  });

  it("같은 멱등키 두 번 → update 1회, 두 번째는 duplicate", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "master", "대표"));
    await call({ dlqItemId: "d1" }, "same");
    const second = await call({ dlqItemId: "d1" }, "same");
    expect(second.status).toBe(200);
    expect((await second.json()).duplicate).toBe(true);
    expect(dlqWrites()).toHaveLength(1);
  });

  it("이미 resolved:true 인 문서를 다른 키로 → 200 duplicate + 쓰기 0회", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "master", "대표"));
    mocks.store.set("System_DLQ/d-already", { company_code: "COMP-A", resolved: true });
    const res = await call({ dlqItemId: "d-already" }, "other-key");
    expect(res.status).toBe(200);
    expect((await res.json()).duplicate).toBe(true);
    expect(mocks.writes).toHaveLength(0);
  });

  it.each(["a/b", ".", "a".repeat(129)])("dlqItemId %s 비정상 400 + 쓰기 0회", async (badId) => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "master", "대표"));
    const res = await call({ dlqItemId: badId });
    expect(res.status).toBe(400);
    expect(mocks.writes).toHaveLength(0);
  });

  it("Idempotency-Key 헤더 비정상(공백) 400 + 쓰기 0회", async () => {
    mocks.verifyUser.mockResolvedValue(user("COMP-A", "master", "대표"));
    const res = await call({ dlqItemId: "d1" }, "k 1");
    expect(res.status).toBe(400);
    expect(mocks.writes).toHaveLength(0);
  });
});
