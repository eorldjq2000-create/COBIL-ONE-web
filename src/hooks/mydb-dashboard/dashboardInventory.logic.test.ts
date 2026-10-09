import { describe, it, expect } from "vitest";
import {
  sortDashboardItems,
  computeInventorySignals,
  paginate,
  totalPagesOf,
} from "./dashboardInventory.logic";
import type { Item, InventoryList } from "./types";

describe("sortDashboardItems", () => {
  const todayKst = "2026-10-09";
  const lists: InventoryList[] = [
    { list_id: "l1", list_name: "가나창고" },
    { list_id: "l2", list_name: "다라창고" },
  ];

  const createItem = (overrides: Partial<Item>): Item => ({
    item_id: "id",
    list_id: "l1",
    folder_id: "f1",
    item_name: "테스트",
    sku_code: "SKU-1",
    quantity: 10,
    unit: "개",
    safety_stock: 5,
    status: "정상",
    ...overrides,
  });

  it("상태 정렬이 한국 날짜 기준 (만료됨/임박/정상)", () => {
    const expired = createItem({ item_id: "1", expiration_date: "2026-10-01" }); // 만료됨
    const expiring = createItem({ item_id: "2", expiration_date: "2026-10-15" }); // 임박
    const normal = createItem({ item_id: "3", expiration_date: "2026-12-01" }); // 정상

    const sortedAsc = sortDashboardItems([normal, expired, expiring], lists, "status", "asc", todayKst);
    const sortedDesc = sortDashboardItems([normal, expired, expiring], lists, "status", "desc", todayKst);

    // localeCompare 순서: 만료됨 < 임박 < 정상
    expect(sortedAsc.map((i) => i.item_id)).toEqual(["1", "2", "3"]);
    expect(sortedDesc.map((i) => i.item_id)).toEqual(["3", "2", "1"]);
  });

  it("숫자 정렬 오름·내림 (quantity)", () => {
    const a = createItem({ item_id: "1", quantity: 10 });
    const b = createItem({ item_id: "2", quantity: 5 });
    const c = createItem({ item_id: "3", quantity: 20 });

    const asc = sortDashboardItems([a, b, c], lists, "quantity", "asc", todayKst);
    expect(asc.map((i) => i.quantity)).toEqual([5, 10, 20]);

    const desc = sortDashboardItems([a, b, c], lists, "quantity", "desc", todayKst);
    expect(desc.map((i) => i.quantity)).toEqual([20, 10, 5]);
  });

  it("한글 이름 정렬 (item_name)", () => {
    const a = createItem({ item_name: "가방" });
    const b = createItem({ item_name: "다람쥐" });
    const c = createItem({ item_name: "나비" });

    const asc = sortDashboardItems([b, a, c], lists, "item_name", "asc", todayKst);
    expect(asc.map((i) => i.item_name)).toEqual(["가방", "나비", "다람쥐"]);
  });

  it("목록 이름 정렬 (list_name)", () => {
    const a = createItem({ item_id: "1", list_id: "l2" }); // 다라창고
    const b = createItem({ item_id: "2", list_id: "l1" }); // 가나창고

    const asc = sortDashboardItems([a, b], lists, "list_name", "asc", todayKst);
    expect(asc.map((i) => i.item_id)).toEqual(["2", "1"]);
  });
});

describe("computeInventorySignals", () => {
  const todayKst = "2026-10-09";

  const createItem = (overrides: Partial<Item>): Item => ({
    item_id: "id",
    list_id: "l1",
    folder_id: "f1",
    item_name: "테스트",
    sku_code: "SKU-1",
    quantity: 10,
    unit: "개",
    safety_stock: 5,
    status: "정상",
    ...overrides,
  });

  it("임박 30일 포함, 31일 제외, 지난 날짜가 맨 앞", () => {
    // 2026-10-09 기준
    // 2026-10-01: -8일 (지난 날짜)
    // 2026-11-08: +30일 (30일 포함)
    // 2026-11-09: +31일 (31일 제외)
    // 2026-10-10: +1일
    const past = createItem({ item_id: "past", expiration_date: "2026-10-01" });
    const exact30 = createItem({ item_id: "exact30", expiration_date: "2026-11-08" });
    const day31 = createItem({ item_id: "day31", expiration_date: "2026-11-09" });
    const near = createItem({ item_id: "near", expiration_date: "2026-10-10" });
    const noExp = createItem({ item_id: "noExp" });

    const { expiring } = computeInventorySignals([exact30, day31, past, near, noExp], todayKst);

    expect(expiring.map((i) => i.item_id)).toEqual(["past", "near", "exact30"]);
    expect(expiring[0]._diffDays).toBe(-8);
    expect(expiring[1]._diffDays).toBe(1);
    expect(expiring[2]._diffDays).toBe(30);
  });

  it("부족·품절만 lowStock", () => {
    const low = createItem({ item_id: "1", status: "부족" });
    const out = createItem({ item_id: "2", status: "품절" });
    const normal = createItem({ item_id: "3", status: "정상" });
    const excess = createItem({ item_id: "4", status: "과다" });

    const { lowStock } = computeInventorySignals([low, out, normal, excess], todayKst);
    expect(lowStock.map((i) => i.item_id)).toEqual(["1", "2"]);
  });

  it("원본 불변 (input items의 _diffDays 오염 없음)", () => {
    const item = createItem({ item_id: "orig", expiration_date: "2026-10-15" });
    const { expiring } = computeInventorySignals([item], todayKst);

    expect(expiring[0]._diffDays).toBe(6);
    expect((item as any)._diffDays).toBeUndefined();
  });
});

describe("paginate and totalPagesOf", () => {
  it("0건 페이지 1, 101건 → 3쪽", () => {
    expect(totalPagesOf(0, 50)).toBe(1);
    expect(totalPagesOf(50, 50)).toBe(1);
    expect(totalPagesOf(51, 50)).toBe(2);
    expect(totalPagesOf(101, 50)).toBe(3);
  });

  it("paginate 페이징 슬라이스", () => {
    const items = Array.from({ length: 105 }, (_, i) => i + 1);
    expect(paginate(items, 1, 50)).toHaveLength(50);
    expect(paginate(items, 1, 50)[0]).toBe(1);
    expect(paginate(items, 1, 50)[49]).toBe(50);

    expect(paginate(items, 3, 50)).toEqual([101, 102, 103, 104, 105]);
  });
});
