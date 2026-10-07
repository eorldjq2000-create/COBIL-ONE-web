import { describe, it, expect } from "vitest";
import { buildInstructLines, clampLineQty, buildInstructBody, type InstructLine } from "./shipmentInstructLines";

const line = (o: Partial<InstructLine> = {}): InstructLine => ({
  item_key: "A", item_name: "A", remaining: 5, qty: 5, bin_location_code: "B1", ...o,
});

describe("buildInstructLines", () => {
  it("remaining_qty 우선", () => {
    const r = buildInstructLines({ items: [{ item_id: "x", item_name: "X", quantity: 10, shipped_qty: 2, remaining_qty: 3 }] });
    expect(r[0].remaining).toBe(3);
    expect(r[0].qty).toBe(3);
  });
  it("remaining_qty 없으면 quantity|qty - shipped_qty", () => {
    const r = buildInstructLines({ items: [{ item_id: "a", quantity: 10, shipped_qty: 4 }, { item_id: "b", qty: 7 }] });
    expect(r.map((l) => l.remaining).sort()).toEqual([6, 7]);
  });
  it("남은 수량 0 행 제외", () => {
    const r = buildInstructLines({ items: [{ item_id: "a", quantity: 5, shipped_qty: 5 }, { item_id: "b", remaining_qty: 0 }] });
    expect(r).toEqual([]);
  });
  it("bin_location_code 정렬", () => {
    const r = buildInstructLines({ items: [
      { item_id: "a", qty: 1, bin_location_code: "Z" },
      { item_id: "b", qty: 1, bin_location_code: "A" },
    ] });
    expect(r.map((l) => l.item_key)).toEqual(["b", "a"]);
  });
  it("item_id null 이면 item_key = item_name", () => {
    const r = buildInstructLines({ items: [{ item_id: null, item_name: "볼트", qty: 2 }] });
    expect(r[0].item_key).toBe("볼트");
  });
});

describe("clampLineQty", () => {
  it("범위 안 정수는 그대로", () => expect(clampLineQty(line(), 3)).toBe(3));
  it("0 허용", () => expect(clampLineQty(line(), 0)).toBe(0));
  it("음수·소수·초과는 기존 값 유지", () => {
    const l = line({ qty: 4 });
    expect(clampLineQty(l, -1)).toBe(4);
    expect(clampLineQty(l, 1.5)).toBe(4);
    expect(clampLineQty(l, 6)).toBe(4);
  });
});

describe("buildInstructBody", () => {
  const base = { salesOrderId: "S1", warehouseId: "W1", lines: [line()] };
  it("송장 없이 ok, lines 형식 { item_key, qty }", () => {
    const r = buildInstructBody(base);
    expect(r).toEqual({ ok: true, body: { salesOrderId: "S1", warehouseId: "W1", lines: [{ item_key: "A", qty: 5 }] } });
  });
  it("수주 없음 NO_ORDER", () => {
    expect(buildInstructBody({ ...base, salesOrderId: "" })).toEqual({ ok: false, reason: "NO_ORDER" });
  });
  it("창고 없음 NO_WAREHOUSE", () => {
    expect(buildInstructBody({ ...base, warehouseId: "" })).toEqual({ ok: false, reason: "NO_WAREHOUSE" });
  });
  it("전부 0 이면 NO_LINES", () => {
    expect(buildInstructBody({ ...base, lines: [line({ qty: 0 })] })).toEqual({ ok: false, reason: "NO_LINES" });
  });
  it("택배사·송장 있으면 포함", () => {
    const r = buildInstructBody({ ...base, carrier: "CJ", invoiceNo: "123" });
    expect(r.ok && r.body).toMatchObject({ carrierName: "CJ", trackingNumber: "123" });
  });
});
