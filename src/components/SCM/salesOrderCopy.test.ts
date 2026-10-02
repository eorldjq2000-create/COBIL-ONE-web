import { describe, it, expect } from "vitest";
import { toCopyDraft } from "./salesOrderCopy";

describe("toCopyDraft", () => {
  it("거래처 ID와 메모를 올바르게 복사한다", () => {
    const order = {
      client_id: "CLIENT-100",
      memo: "정기 납품 건",
      delivery_date: "2026-10-15",
    };
    const items = [
      { item_id: "ITM-1", item_name: "모터 부품", qty: 5, unit_price: 12000 },
    ];

    const draft = toCopyDraft(order, items);
    expect(draft.clientId).toBe("CLIENT-100");
    expect(draft.memo).toBe("정기 납품 건");
    expect((draft as any).deliveryDate).toBeUndefined();
    expect((draft as any).delivery_date).toBeUndefined();
  });

  it("수량이 0 이하인 품목은 복사에서 제외한다", () => {
    const order = { client_id: "C-1", memo: "테스트" };
    const items = [
      { item_id: "1", item_name: "정상품목", qty: 10, unit_price: 1000 },
      { item_id: "2", item_name: "수량0품목", qty: 0, unit_price: 500 },
      { item_id: "3", item_name: "음수품목", qty: -2, unit_price: 300 },
    ];

    const draft = toCopyDraft(order, items);
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toEqual({
      item_id: "1",
      item_name: "정상품목",
      qty: 10,
      unit_price: 1000,
    });
  });

  it("qty 와 quantity, unit_price 와 price 필드 혼용을 모두 처리한다", () => {
    const order = { customer_id: "C-2" };
    const items = [
      { item_id: "A", item_name: "품목A", quantity: 3, price: 5000 },
    ];

    const draft = toCopyDraft(order, items);
    expect(draft.clientId).toBe("C-2");
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toEqual({
      item_id: "A",
      item_name: "품목A",
      qty: 3,
      unit_price: 5000,
    });
  });

  it("유효 품목이 없거나 빈 배열일 경우 기본 1개 입력 행을 제공한다", () => {
    const order = { client_id: "C-3", memo: "" };
    const draftEmpty = toCopyDraft(order, []);
    expect(draftEmpty.items).toEqual([{ item_id: null, item_name: "", qty: 1, unit_price: 0 }]);

    const draftZeroOnly = toCopyDraft(order, [{ item_id: "X", item_name: "0개", qty: 0, unit_price: 100 }]);
    expect(draftZeroOnly.items).toEqual([{ item_id: null, item_name: "", qty: 1, unit_price: 0 }]);
  });

  it("order나 items가 null 또는 undefined인 경우에도 안전하게 기본 드래프트를 반환한다", () => {
    const draft = toCopyDraft(null, undefined);
    expect(draft.clientId).toBe("");
    expect(draft.memo).toBe("");
    expect(draft.items).toEqual([{ item_id: null, item_name: "", qty: 1, unit_price: 0 }]);
  });
});
