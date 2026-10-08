import { describe, it, expect, vi } from "vitest";
import { matchAuditItemId, nextScanQty, resolveScanAuditItem } from "./auditScan.logic";
import type { AuditInput } from "@/hooks/useInventoryAudit";

describe("auditScan.logic", () => {
  const dummyInputs: AuditInput[] = [
    { item_id: "ITEM-001", list_id: "WH-A", item_name: "자재A", system_qty: 10, physical_qty: 10 },
    { item_id: "ITEM-002", list_id: "WH-A", item_name: "자재B", system_qty: 20, physical_qty: 20 },
  ];

  describe("matchAuditItemId", () => {
    it("일치: 정확히 일치하는 품목 ID를 반환한다", () => {
      expect(matchAuditItemId(dummyInputs, "ITEM-001")).toBe("ITEM-001");
      expect(matchAuditItemId(dummyInputs, "ITEM-002")).toBe("ITEM-002");
    });

    it("앞뒤 공백: 공백이 포함된 코드도 정상 매칭된다", () => {
      expect(matchAuditItemId(dummyInputs, "  ITEM-001  ")).toBe("ITEM-001");
      expect(matchAuditItemId(dummyInputs, "\nITEM-002\t")).toBe("ITEM-002");
    });

    it("없는 코드 null: 실사 목록에 없는 코드는 null을 반환한다", () => {
      expect(matchAuditItemId(dummyInputs, "NON-EXISTENT")).toBeNull();
    });

    it("빈 문자열 null: 빈 문자열이나 공백 문자열은 null을 반환한다", () => {
      expect(matchAuditItemId(dummyInputs, "")).toBeNull();
      expect(matchAuditItemId(dummyInputs, "   ")).toBeNull();
      expect(matchAuditItemId(dummyInputs, "\t\n")).toBeNull();
    });
  });

  describe("nextScanQty", () => {
    it("첫 스캔 1: 처음 찍은 품목은 수량이 1로 시작한다", () => {
      const scanned: Record<string, number> = {};
      const res = nextScanQty(scanned, "ITEM-001");
      expect(res.qty).toBe(1);
      expect(res.scanned).toEqual({ "ITEM-001": 1 });
    });

    it("두 번째 2: 이미 찍은 품목은 이전 값 +1이 된다", () => {
      const scanned = { "ITEM-001": 1 };
      const res = nextScanQty(scanned, "ITEM-001");
      expect(res.qty).toBe(2);
      expect(res.scanned).toEqual({ "ITEM-001": 2 });
    });

    it("다른 품목은 독립: 다른 품목을 찍어도 기존 품목 수량에 영향을 주지 않는다", () => {
      const scanned = { "ITEM-001": 5 };
      const res = nextScanQty(scanned, "ITEM-002");
      expect(res.qty).toBe(1);
      expect(res.scanned).toEqual({ "ITEM-001": 5, "ITEM-002": 1 });
    });

    it("원본 scanned 불변: 원본 객체를 직접 수정하지 않고 새 객체를 반환한다", () => {
      const scanned = Object.freeze({ "ITEM-001": 3 });
      const res = nextScanQty(scanned, "ITEM-001");
      expect(res.qty).toBe(4);
      expect(res.scanned).toEqual({ "ITEM-001": 4 });
      expect(scanned["ITEM-001"]).toBe(3);
      expect(res.scanned).not.toBe(scanned);
    });
  });

  describe("resolveScanAuditItem", () => {
    it("화면 목록에 있는 품목을 직접 스캔하면 즉시 매칭된다", async () => {
      const apiFetch = vi.fn();
      const res = await resolveScanAuditItem("ITEM-001", dummyInputs, {}, apiFetch);
      expect(res.status).toBe("FOUND");
      expect(res.targetId).toBe("ITEM-001");
      expect(res.qty).toBe(1);
      expect(res.itemName).toBe("자재A");
      expect(apiFetch).not.toHaveBeenCalled();
    });

    it("직접 매칭 실패 시 /api/inventory/scan-resolve API를 호출하여 매칭한다", async () => {
      const apiFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ items: [{ id: "ITEM-002" }] }),
      });
      const res = await resolveScanAuditItem("BARCODE-XYZ", dummyInputs, { "ITEM-002": 2 }, apiFetch);
      expect(res.status).toBe("FOUND");
      expect(res.targetId).toBe("ITEM-002");
      expect(res.qty).toBe(3);
      expect(res.itemName).toBe("자재B");
      expect(apiFetch).toHaveBeenCalledWith("/api/inventory/scan-resolve", expect.objectContaining({ method: "POST" }));
    });

    it("API 결과도 목록에 없으면 NOT_FOUND를 반환한다", async () => {
      const apiFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ items: [{ id: "ITEM-999" }] }),
      });
      const res = await resolveScanAuditItem("UNKNOWN-CODE", dummyInputs, {}, apiFetch);
      expect(res.status).toBe("NOT_FOUND");
    });

    it("빈 코드는 API 호출 없이 NOT_FOUND를 반환한다", async () => {
      const apiFetch = vi.fn();
      const res = await resolveScanAuditItem("   ", dummyInputs, {}, apiFetch);
      expect(res.status).toBe("NOT_FOUND");
      expect(apiFetch).not.toHaveBeenCalled();
    });
  });
});
