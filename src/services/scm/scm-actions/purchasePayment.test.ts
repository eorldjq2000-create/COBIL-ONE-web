import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: vi.fn(() => "MOCK_TIMESTAMP"), increment: vi.fn((n) => n) },
}));
vi.mock("@/lib/moduleEntitlement", () => ({ checkModuleEntitlement: vi.fn() }));
vi.mock("@/lib/finance/postingMode", () => ({
  getPostingMode: vi.fn().mockResolvedValue("IMMEDIATE"),
  resolveEntryStatus: vi.fn(() => "POSTED"),
}));

import { checkModuleEntitlement } from "@/lib/moduleEntitlement";
import { handlePurchasePayment } from "./purchasePayment";

describe("purchasePayment tests (#7, #10, #16)", () => {
  let transaction: any, adminDb: any, companyRef: any, hasWritten = false;
  const poRef = { id: "PO-200" };
  const mockPayDoc = (overrides: any = {}) => ({
    id: "PAY_PO-200_1",
    data: () => ({ id: "PAY_PO-200_1", type: "PAYMENT", ref_type: "PO_PAYMENT", amount: -40000,
      supplier_id: "SUPP-1", payment_seq: 1, allocated_amount: 0, ...overrides }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    vi.mocked(checkModuleEntitlement).mockResolvedValue({ allowed: true });
    const setMock = vi.fn((_ref?: any, _data?: any) => { hasWritten = true; });
    transaction = {
      get: vi.fn(async () => {
        if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
        return { exists: false };
      }),
      set: setMock,
      create: vi.fn((ref: any, data: any) => { hasWritten = true; return setMock(ref, data); }),
      update: vi.fn(() => { hasWritten = true; }),
      delete: vi.fn(() => { hasWritten = true; }),
    };
    adminDb = {
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) })) })),
      })),
    };
    companyRef = {
      collection: vi.fn((name: string) => ({
        doc: vi.fn((id?: string) => (name === "PurchaseOrders" ? poRef : { id: id || "JE-1" })),
        where: vi.fn(() => ({ id: "payables-query" })),
      })),
    };
  });

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: { order_id: "PO-200", ...payloadOverrides }, companyRef, adminDb, uid: "buyer-1", company_code: "COMP-1", role: "admin" });

  it("performs partial payment with payment_amount and marks PO PARTIALLY_PAID (#7)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) {
        return { exists: true, data: () => ({ status: "APPROVED", total_amount: 100000, supplier_id: "SUPP-1", payment_status: "UNPAID" }) };
      }
      return { exists: false, empty: false, docs: [{ id: "PUR_1", data: () => ({ amount: 100000, type: "PURCHASE" }) }] };
    });

    const res = await handlePurchasePayment(getCtx({ paid: true, payment_amount: 40000 }) as any);
    expect(res.status).toBe(200);
    expect((await res.json()).payment_status).toBe("PARTIALLY_PAID");
    expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({
      payment_seq: 1, cumulative_paid_amount: 40000, payment_status: "PARTIALLY_PAID" }));
    expect(transaction.set).toHaveBeenCalledWith(expect.objectContaining({ id: "PAY_PO-200_1" }),
      expect.objectContaining({ type: "PAYMENT", amount: -40000, supplier_id: "SUPP-1" }));
  });

  it("rejects payment exceeding netPayable with 409 and 0 writes (#7)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) {
        return { exists: true, data: () => ({ status: "APPROVED", total_amount: 50000, supplier_id: "SUPP-1", payment_status: "UNPAID" }) };
      }
      return { exists: false, empty: false, docs: [{ id: "PUR_1", data: () => ({ amount: 50000, type: "PURCHASE" }) }] };
    });

    const res = await handlePurchasePayment(getCtx({ paid: true, payment_amount: 60000 }) as any);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("PAYMENT_EXCEEDS_PAYABLE");
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("rejects non-positive and invalid payment_amount with 400", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) return { exists: true, data: () => ({ status: "APPROVED", total_amount: 50000 }) };
      return { exists: false, empty: true, docs: [] };
    });
    for (const invalid of [-500, "40000", true, 10.5]) {
      const res = await handlePurchasePayment(getCtx({ paid: true, payment_amount: invalid }) as any);
      expect(res.status).toBe(400);
    }
    expect(transaction.set).not.toHaveBeenCalled();
  });

  it("single cap formula allows payment up to total - cum when PUR is 0 (#7)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) {
        return { exists: true, data: () => ({ status: "APPROVED", total_amount: 100000, cumulative_paid_amount: 20000, supplier_id: "SUPP-1" }) };
      }
      return { exists: false, empty: true, docs: [] };
    });
    const res = await handlePurchasePayment(getCtx({ paid: true, payment_amount: 50000 }) as any);
    expect(res.status).toBe(200);
    expect(transaction.set).toHaveBeenCalledWith(expect.objectContaining({ id: "PAY_PO-200_1" }), expect.objectContaining({ amount: -50000 }));
  });

  it("cancels last payment and records PAYREV_ reversal entry (#10)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) {
        return { exists: true, data: () => ({
          status: "APPROVED", total_amount: 100000, supplier_id: "SUPP-1", payment_seq: 1, cumulative_paid_amount: 40000,
        }) };
      }
      if (target.id === "payables-query") return { empty: false, docs: [mockPayDoc({ journal_id: "JE-PAY-1" })] };
      if (target.id === "JE-PAY-1") {
        return { exists: true, data: () => ({
          id: "JE-PAY-1", total_amount: 40000, status: "POSTED",
          lines: [{ account_code: "251", debit: 40000, credit: 0 }, { account_code: "103", debit: 0, credit: 40000 }],
        }) };
      }
      return { exists: false };
    });

    const res = await handlePurchasePayment(getCtx({ paid: false }) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({
      payment_status: "UNPAID", cumulative_paid_amount: 0 }));
    expect(transaction.set).toHaveBeenCalledWith(expect.objectContaining({ id: "PAYREV_PO-200_1" }),
      expect.objectContaining({ type: "PAYMENT", amount: 40000, ref_type: "PO_PAYMENT_REVERSAL" }));
  });

  it("rejects cancellation of allocated payment with 409 PAYMENT_ALLOCATED (#10)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) return { exists: true, data: () => ({ status: "APPROVED", payment_seq: 1, cumulative_paid_amount: 40000 }) };
      if (target.id === "payables-query") return { empty: false, docs: [mockPayDoc({ allocated_amount: 20000 })] };
      return { exists: false };
    });

    const res = await handlePurchasePayment(getCtx({ paid: false }) as any);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("PAYMENT_ALLOCATED");
    expect(transaction.set).not.toHaveBeenCalled();
  });

  it("cancels DRAFT journal without creating reversal journal (#10)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) return { exists: true, data: () => ({ status: "APPROVED", payment_seq: 1, cumulative_paid_amount: 40000 }) };
      if (target.id === "payables-query") return { empty: false, docs: [mockPayDoc({ journal_id: "JE-DRAFT" })] };
      if (target.id === "JE-DRAFT") return { exists: true, data: () => ({ id: "JE-DRAFT", status: "DRAFT" }) };
      return { exists: false };
    });

    const res = await handlePurchasePayment(getCtx({ paid: false }) as any);
    expect(res.status).toBe(200);
    expect(transaction.update).toHaveBeenCalledWith(expect.objectContaining({ id: "JE-DRAFT" }), expect.objectContaining({ status: "CANCELLED" }));
  });

  it("rejects cancellation with 409 ALREADY_REVERSED if journal already has reversed_by (#10)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) return { exists: true, data: () => ({ status: "APPROVED", payment_seq: 1, cumulative_paid_amount: 40000 }) };
      if (target.id === "payables-query") return { empty: false, docs: [mockPayDoc({ journal_id: "JE-REV" })] };
      if (target.id === "JE-REV") return { exists: true, data: () => ({ id: "JE-REV", status: "POSTED", reversed_by: "JE-PRIOR-REV" }) };
      return { exists: false };
    });

    const res = await handlePurchasePayment(getCtx({ paid: false }) as any);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("ALREADY_REVERSED");
  });

  it("rejects cancellation with 409 ALREADY_EXISTS if tx.create throws code 6 (#10)", async () => {
    transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error("Firestore transactions require all reads before writes");
      if (target === poRef) return { exists: true, data: () => ({ status: "APPROVED", payment_seq: 1, cumulative_paid_amount: 40000 }) };
      if (target.id === "payables-query") return { empty: false, docs: [mockPayDoc()] };
      return { exists: false };
    });
    transaction.create.mockImplementation(() => { throw Object.assign(new Error("Doc already exists"), { code: 6 }); });

    const res = await handlePurchasePayment(getCtx({ paid: false }) as any);
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("ALREADY_EXISTS");
  });
});
