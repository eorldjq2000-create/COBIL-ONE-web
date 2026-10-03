import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    increment: vi.fn((n: number) => ({ _increment: n })),
    serverTimestamp: vi.fn(() => "MOCK_TIMESTAMP"),
  },
}));

vi.mock("@/lib/db/processConfirmShipment", () => ({
  processConfirmShipment: vi.fn(),
}));

import { handleAcceptEstimate } from "./estimates";
import type { ScmActionContext } from "./types";

function assertNoUndefined(data: unknown): void {
  if (data === undefined) {
    throw new Error("Undefined value passed to Firestore write");
  }
  if (data !== null && typeof data === "object") {
    for (const val of Object.values(data)) {
      assertNoUndefined(val);
    }
  }
}

describe("handleAcceptEstimate duplicate prevention", () => {
  let hasWritten: boolean;
  let updateCalls: Array<{ ref: unknown; data: unknown }>;
  let setCalls: Array<{ ref: unknown; data: unknown; options?: unknown }>;
  let mockEstimateData: { status: string; supplier_id?: string; total_amount?: number } | null;
  let estimateExists: boolean;

  const estimateRef = { id: "EST-001", path: "Companies/COMP-A/Estimates/EST-001" };
  const poRef = { id: "PO-999", path: "Companies/COMP-A/PurchaseOrders/PO-999" };
  const supplierRef = { id: "SUP-001", path: "Companies/COMP-A/SupplierQualityStats/SUP-001" };

  const transaction = {
    get: vi.fn(async (targetRef: { id: string }) => {
      if (hasWritten) {
        throw new Error("Firestore transactions require all reads to execute before writes.");
      }
      if (targetRef.id === "EST-001") {
        return {
          exists: estimateExists,
          data: () => (estimateExists ? mockEstimateData : undefined),
        };
      }
      return { exists: false, data: () => undefined };
    }),
    set: vi.fn((ref: unknown, data: unknown, options?: unknown) => {
      assertNoUndefined(data);
      hasWritten = true;
      setCalls.push({ ref, data, options });
    }),
    update: vi.fn((ref: unknown, data: unknown) => {
      assertNoUndefined(data);
      hasWritten = true;
      updateCalls.push({ ref, data });
    }),
  };

  const adminDb = {
    runTransaction: vi.fn(async (callback: (tx: typeof transaction) => Promise<unknown>) => {
      return callback(transaction);
    }),
  };

  const companyRef = {
    collection: vi.fn((name: string) => ({
      doc: vi.fn((id?: string) => {
        if (name === "Estimates") return estimateRef;
        if (name === "PurchaseOrders") return poRef;
        if (name === "SupplierQualityStats") return supplierRef;
        return { id: id ?? "random-doc" };
      }),
    })),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    updateCalls = [];
    setCalls = [];
    estimateExists = true;
    mockEstimateData = {
      status: "PENDING",
      supplier_id: "SUP-001",
      total_amount: 150000,
    };
  });

  const createContext = (estimateId = "EST-001"): ScmActionContext => ({
    payload: { estimateId },
    companyRef,
    adminDb,
    uid: "manager-uid",
    company_code: "COMP-A",
  });

  it("first accept: successfully updates estimate to ACCEPTED and creates PO", async () => {
    const res = await handleAcceptEstimate(createContext());
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(updateCalls.length).toBe(1);
    expect(updateCalls[0].data).toMatchObject({
      status: "ACCEPTED",
      accepted_by: "manager-uid",
    });
    expect(setCalls.length).toBeGreaterThanOrEqual(1);
    expect(setCalls[0].data).toMatchObject({
      status: "CREATED_FROM_ESTIMATE",
      estimate_id: "EST-001",
      company_code: "COMP-A",
    });
  });

  it("second accept: already ACCEPTED estimate returns 409 and executes 0 writes", async () => {
    mockEstimateData = {
      status: "ACCEPTED",
      supplier_id: "SUP-001",
      total_amount: 150000,
    };

    const res = await handleAcceptEstimate(createContext());
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBe("이미 수락된 견적입니다.");
    expect(updateCalls.length).toBe(0);
    expect(setCalls.length).toBe(0);
    expect(hasWritten).toBe(false);
  });

  it("missing estimate: returns 404 and executes 0 writes", async () => {
    estimateExists = false;

    const res = await handleAcceptEstimate(createContext());
    const json = await res.json();

    expect(res.status).toBe(404);
    expect(json.error).toBe("Estimate not found");
    expect(updateCalls.length).toBe(0);
    expect(setCalls.length).toBe(0);
    expect(hasWritten).toBe(false);
  });
});
