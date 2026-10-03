import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: vi.fn(() => "MOCK_TIMESTAMP"), increment: vi.fn((n) => n) },
}));

vi.mock("@/lib/moduleEntitlement", () => ({
  checkModuleEntitlement: vi.fn(),
}));

vi.mock("@/lib/finance/postingMode", () => ({
  getPostingMode: vi.fn().mockResolvedValue("IMMEDIATE"),
  resolveEntryStatus: vi.fn(() => "POSTED"),
}));

import { checkModuleEntitlement } from "@/lib/moduleEntitlement";
import { handleClosePo, handleMarkPoPaid } from "./purchaseOrderActions";

describe("purchaseOrderActions", () => {
  let hasWritten = false;
  let transaction: any;
  let adminDb: any;
  let companyRef: any;
  const poRef = { id: "PO-100" };
  const journalRef = { id: "JE-PAYMENT-1" };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    transaction = {
      get: vi.fn(async () => {
        if (hasWritten) throw new Error("Firestore transactions require all reads to execute before writes.");
        return { exists: false, data: () => ({}) };
      }),
      set: vi.fn(() => { hasWritten = true; }), create: vi.fn(() => { hasWritten = true; }),
      update: vi.fn(() => { hasWritten = true; }), delete: vi.fn(() => { hasWritten = true; }),
    };
    adminDb = { runTransaction: vi.fn(async (cb: any) => cb(transaction)) };
    companyRef = {
      collection: vi.fn((name: string) => ({
        doc: vi.fn(() => (name === "PurchaseOrders" ? poRef : name === "JournalEntries" ? journalRef : { id: "other" })),
        where: vi.fn(() => ({
          get: vi.fn(async () => {
            if (hasWritten) throw new Error("Firestore transactions require all reads to execute before writes.");
            return { empty: true, docs: [] };
          }),
        })),
      })),
    };
  });

  const getCtx = (payloadOverrides: any = {}) => ({
    payload: { order_id: "PO-100", ...payloadOverrides },
    companyRef, adminDb, uid: "user-buyer", company_code: "COMP-TEST",
  });

  describe("handleClosePo", () => {
    it("successfully closes PO in APPROVED or PENDING_INBOUND status", async () => {
      transaction.get.mockResolvedValueOnce({
        exists: true,
        data: () => ({ status: "APPROVED", po_number: "PO-100" }),
      });

      const res = await handleClosePo(
        getCtx({ reason: "공급사 단종으로 잔량 5개 취소" }) as any
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.status).toBe("COMPLETED");

      expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({
        status: "COMPLETED", closed_reason: "공급사 단종으로 잔량 5개 취소", closed_by: "user-buyer"
      }));
    });

    it("returns 409 when attempting to close PO with RECEIVED status", async () => {
      transaction.get.mockResolvedValueOnce({
        exists: true,
        data: () => ({ status: "RECEIVED" }),
      });

      const res = await handleClosePo(getCtx({ reason: "이미 입고됨" }) as any);
      expect(res.status).toBe(409);
      expect(transaction.update).not.toHaveBeenCalled();
      const data = await res.json();
      expect(data.error).toContain("마감 가능한 발주 상태가 아닙니다");
    });
  });

  describe("handleMarkPoPaid", () => {
    it("creates 1 balanced journal entry (251 debit / 103 credit) when finance is subscribed", async () => {
      vi.mocked(checkModuleEntitlement).mockResolvedValue({ allowed: true });
      transaction.get.mockResolvedValueOnce({
        exists: true,
        data: () => ({
          status: "RECEIVED",
          total_amount: 150000,
          supplier_id: "SUPP-01",
          payment_status: "UNPAID",
        }),
      });

      const res = await handleMarkPoPaid(getCtx({ paid: true }) as any);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.payment_status).toBe("PAID");

      expect(transaction.update).toHaveBeenCalledWith(poRef, expect.objectContaining({
        payment_status: "PAID", paid_by: "user-buyer"
      }));

      expect(transaction.set).toHaveBeenCalledTimes(2);
      expect(transaction.set).toHaveBeenCalledWith(
        journalRef,
        expect.objectContaining({
          type: "MANUAL",
          source: "PURCHASE_PAYMENT",
          source_doc_id: "PO-100",
          total_amount: 150000,
          status: "POSTED",
          lines: [
            expect.objectContaining({ account_code: "251", debit: 150000, credit: 0 }),
            expect.objectContaining({ account_code: "103", debit: 0, credit: 150000 }),
          ],
        })
      );
    });

    it("updates PO payment status to PAID without creating journal entries when finance is not subscribed", async () => {
      vi.mocked(checkModuleEntitlement).mockResolvedValue({ allowed: false });
      transaction.get.mockResolvedValueOnce({
        exists: true,
        data: () => ({
          status: "RECEIVED",
          total_amount: 150000,
          payment_status: "UNPAID",
        }),
      });

      const res = await handleMarkPoPaid(getCtx({ paid: true }) as any);
      expect(res.status).toBe(200);
      expect(transaction.update).toHaveBeenCalledWith(
        poRef,
        expect.objectContaining({
          payment_status: "PAID",
        })
      );
      expect(transaction.set).not.toHaveBeenCalled();
    });

    it("does not create duplicate journal entry if PO is already PAID (returns 200 alreadyPaid)", async () => {
      vi.mocked(checkModuleEntitlement).mockResolvedValue({ allowed: true });
      transaction.get.mockResolvedValueOnce({
        exists: true,
        data: () => ({
          status: "RECEIVED",
          total_amount: 150000,
          payment_status: "PAID",
        }),
      });

      const res = await handleMarkPoPaid(getCtx({ paid: true }) as any);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.alreadyPaid).toBe(true);
      expect(transaction.set).not.toHaveBeenCalled();
      expect(transaction.update).not.toHaveBeenCalled();
    });

    it("does not create journal entries when role:'admin' is passed in payload for unsubscribed company (uses context.role only)", async () => {
      vi.mocked(checkModuleEntitlement).mockResolvedValue({ allowed: false });
      transaction.get.mockResolvedValueOnce({
        exists: true,
        data: () => ({
          status: "RECEIVED",
          total_amount: 150000,
          payment_status: "UNPAID",
        }),
      });

      const res = await handleMarkPoPaid(
        getCtx({ paid: true, role: "admin", _user_role: "admin" }) as any
      );
      expect(res.status).toBe(200);
      expect(checkModuleEntitlement).toHaveBeenCalledWith("COMP-TEST", "finance", undefined);
      expect(transaction.set).not.toHaveBeenCalled();
      expect(transaction.update).toHaveBeenCalledWith(
        poRef,
        expect.objectContaining({
          payment_status: "PAID",
        })
      );
    });
  });
});
