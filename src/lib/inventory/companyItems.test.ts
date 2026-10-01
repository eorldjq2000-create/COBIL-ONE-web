import { describe, expect, it, vi } from "vitest";
import type { Firestore, DocumentReference, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { calculateItemStatus, listCompanyItems } from "./companyItems";

describe("companyItems", () => {
  describe("listCompanyItems", () => {
    it("창고 품목만 필터링하고 listId를 추출한다", async () => {
      const mockDocs: QueryDocumentSnapshot[] = [
        // 1. 포함: 정상 창고 품목
        {
          id: "A",
          ref: { path: "Companies/C1/Lists/L1/Items/A" } as unknown as DocumentReference,
          data: () => ({ company_code: "C1", item_name: "자재A", quantity: 10 }),
        } as unknown as QueryDocumentSnapshot,
        // 2. 제외: 수주 하위 품목
        {
          id: "B",
          ref: { path: "Companies/C1/SalesOrders/S1/Items/B" } as unknown as DocumentReference,
          data: () => ({ company_code: "C1", item_name: "수주품목B", quantity: 5 }),
        } as unknown as QueryDocumentSnapshot,
        // 3. 제외: 타 회사 경로
        {
          id: "C",
          ref: { path: "Companies/C2/Lists/L1/Items/C" } as unknown as DocumentReference,
          data: () => ({ company_code: "C1", item_name: "타사품목C", quantity: 20 }),
        } as unknown as QueryDocumentSnapshot,
        // 4. 제외: 삭제된 품목
        {
          id: "D",
          ref: { path: "Companies/C1/Lists/L1/Items/D" } as unknown as DocumentReference,
          data: () => ({ company_code: "C1", item_name: "삭제품목D", is_deleted: true }),
        } as unknown as QueryDocumentSnapshot,
      ];

      const mockDb = {
        collectionGroup: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ docs: mockDocs }),
          }),
        }),
      } as unknown as Firestore;

      const result = await listCompanyItems(mockDb, "C1");

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("A");
      expect(result[0].listId).toBe("L1");
      expect(result[0].data.item_name).toBe("자재A");
    });
  });

  describe("calculateItemStatus", () => {
    it("0, 안전재고 - 1, 안전재고 경계를 정확히 계산한다", () => {
      const safetyStock = 10;
      // 경계 0
      expect(calculateItemStatus(0, safetyStock)).toBe("품절");
      expect(calculateItemStatus(-1, safetyStock)).toBe("품절");

      // 경계 안전재고 - 1
      expect(calculateItemStatus(safetyStock - 1, safetyStock)).toBe("부족");

      // 경계 안전재고
      expect(calculateItemStatus(safetyStock, safetyStock)).toBe("정상");
      expect(calculateItemStatus(safetyStock + 1, safetyStock)).toBe("정상");
    });
  });
});
