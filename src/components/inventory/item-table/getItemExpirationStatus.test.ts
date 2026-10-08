import { describe, it, expect } from "vitest";
import { getExpirationDays, getItemDisplayStatus } from "./getItemExpirationStatus";
import type { Item } from "@/hooks/useItemTable";

describe("getItemExpirationStatus", () => {
  const todayKst = "2026-10-09";

  const createItem = (expirationDate?: string, status: string = "정상"): Item => ({
    item_id: "test-1",
    folder_id: "folder-1",
    item_name: "테스트 품목",
    sku_code: "SKU-001",
    quantity: 10,
    unit: "EA",
    safety_stock: 5,
    status,
    updated_at: null,
    expiration_date: expirationDate,
  });

  describe("getExpirationDays", () => {
    it("returns correct remaining days for given dates", () => {
      expect(getExpirationDays("2026-10-19", todayKst)).toBe(10);
      expect(getExpirationDays("2026-10-09", todayKst)).toBe(0);
      expect(getExpirationDays("2026-10-08", todayKst)).toBe(-1);
      expect(getExpirationDays("2026-11-08", todayKst)).toBe(30);
      expect(getExpirationDays("2026-11-09", todayKst)).toBe(31);
      expect(getExpirationDays("", todayKst)).toBeNull();
      expect(getExpirationDays(undefined, todayKst)).toBeNull();
      expect(getExpirationDays("abc", todayKst)).toBeNull();
      expect(getExpirationDays("2026-10-19T00:00:00Z", todayKst)).toBe(10);
    });
  });

  describe("getItemDisplayStatus", () => {
    it("returns '만료됨' for expired items (-1 days)", () => {
      const item = createItem("2026-10-08");
      expect(getItemDisplayStatus(item, todayKst)).toBe("만료됨");
    });

    it("returns '임박' for items expiring today (0 days)", () => {
      const item = createItem("2026-10-09");
      expect(getItemDisplayStatus(item, todayKst)).toBe("임박");
    });

    it("returns '임박' for items expiring in 30 days", () => {
      const item = createItem("2026-11-08");
      expect(getItemDisplayStatus(item, todayKst)).toBe("임박");
    });

    it("returns item.status or '정상' for items expiring in 31 days or without expiration date", () => {
      const item31 = createItem("2026-11-09", "정상");
      expect(getItemDisplayStatus(item31, todayKst)).toBe("정상");

      const item31Custom = createItem("2026-11-09", "커스텀상태");
      expect(getItemDisplayStatus(item31Custom, todayKst)).toBe("커스텀상태");

      const itemNoDate = createItem(undefined, "부족");
      expect(getItemDisplayStatus(itemNoDate, todayKst)).toBe("부족");

      const itemEmptyDate = createItem("", "");
      expect(getItemDisplayStatus(itemEmptyDate, todayKst)).toBe("정상");
    });
  });
});
