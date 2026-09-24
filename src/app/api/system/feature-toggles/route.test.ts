import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockDocGet: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock("@/lib/firebaseAdmin", () => ({ adminDb: mocks.adminDb }));
vi.mock("@/lib/api-auth", () => ({
  verifyUser: mocks.verifyUser,
}));

import { GET } from "./route";

describe("GET /api/system/feature-toggles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = "test-project";

    mocks.adminDb.collection.mockImplementation((collName: string) => {
      if (collName === "system_config") {
        return {
          doc: vi.fn((docId: string) => {
            if (docId === "global_apis") {
              return { get: mocks.mockDocGet };
            }
            return { get: vi.fn().mockResolvedValue({ exists: false }) };
          }),
        };
      }
      return { doc: vi.fn(() => ({ get: vi.fn() })) };
    });
  });

  it("rejects unauthorized requests without Authorization header (returns 401)", async () => {
    mocks.verifyUser.mockResolvedValue({ error: "Unauthorized", status: 401 });

    const req = new NextRequest("http://localhost:3000/api/system/feature-toggles", {
      method: "GET",
    });

    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("rejects invalid Bearer token with 401", async () => {
    mocks.verifyUser.mockResolvedValue({ error: "Unauthorized", status: 401 });

    const req = new NextRequest("http://localhost:3000/api/system/feature-toggles", {
      method: "GET",
      headers: { Authorization: "Bearer invalid-token-sample" },
    });

    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });

  it("returns only taxInvoiceEnabled and cardEnabled without leaking sensitive raw API keys", async () => {
    mocks.verifyUser.mockResolvedValue({ uid: "caller-uid", userData: { company_code: "COMP-A" }, status: 200 });

    mocks.mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        tax_invoice_enabled: true,
        card_enabled: true,
        apiKey: "top-secret-popbill-key-99999",
        secretKey: "super-confidential-card-secret",
        popbill_corp_num: "123-45-67890",
        codef_client_id: "codef-client-id-xyz",
        codef_client_secret: "codef-secret-abc",
      }),
    });

    const req = new NextRequest("http://localhost:3000/api/system/feature-toggles", {
      method: "GET",
      headers: { Authorization: "Bearer valid-token" },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    // 🔴 키 유출 방지 검증: 정확히 두 프로퍼티만 존재해야 함
    expect(body).toEqual({
      taxInvoiceEnabled: true,
      cardEnabled: true,
    });
    expect(body).not.toHaveProperty("apiKey");
    expect(body).not.toHaveProperty("secretKey");
    expect(body).not.toHaveProperty("popbill_corp_num");
    expect(body).not.toHaveProperty("codef_client_id");
    expect(body).not.toHaveProperty("codef_client_secret");
    expect(body).not.toHaveProperty("tax_invoice_enabled");
    expect(body).not.toHaveProperty("card_enabled");
    expect(Object.keys(body).sort()).toEqual(["cardEnabled", "taxInvoiceEnabled"]);
  });

  it("returns fail-closed { taxInvoiceEnabled: false, cardEnabled: false } when document does not exist", async () => {
    mocks.verifyUser.mockResolvedValue({ uid: "caller-uid", userData: { company_code: "COMP-A" }, status: 200 });
    mocks.mockDocGet.mockResolvedValue({
      exists: false,
      data: () => undefined,
    });

    const req = new NextRequest("http://localhost:3000/api/system/feature-toggles", {
      method: "GET",
      headers: { Authorization: "Bearer valid-token" },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      taxInvoiceEnabled: false,
      cardEnabled: false,
    });
  });

  it("returns fail-closed { taxInvoiceEnabled: false, cardEnabled: false } when document exists but fields are missing or undefined", async () => {
    mocks.verifyUser.mockResolvedValue({ uid: "caller-uid", userData: { company_code: "COMP-A" }, status: 200 });
    mocks.mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({}),
    });

    const req = new NextRequest("http://localhost:3000/api/system/feature-toggles", {
      method: "GET",
      headers: { Authorization: "Bearer valid-token" },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      taxInvoiceEnabled: false,
      cardEnabled: false,
    });
  });

  it("returns 500 error when firestore read fails (distinguishing read failure from disabled flags)", async () => {
    mocks.verifyUser.mockResolvedValue({ uid: "caller-uid", userData: { company_code: "COMP-A" }, status: 200 });
    mocks.mockDocGet.mockRejectedValue(new Error("Firestore database connection failure"));

    const req = new NextRequest("http://localhost:3000/api/system/feature-toggles", {
      method: "GET",
      headers: { Authorization: "Bearer valid-token" },
    });

    const res = await GET(req);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("Failed to read feature toggles");
  });
});
