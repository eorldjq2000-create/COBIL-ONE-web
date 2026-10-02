import { describe, it, expect } from "vitest";
import { buildUnreceivedRows, UnreceivedOrderLike, UnreceivedPOItemLike } from "./unreceivedReport";

describe("buildUnreceivedRows", () => {
  it("상태가 APPROVED 또는 PENDING_INBOUND인 발주만 포함하고 CANCELLED, COMPLETED 등은 제외한다", () => {
    const orders: UnreceivedOrderLike[] = [
      { id: "1", po_number: "PO-001", supplier_name: "A사", request_date: "2026-10-01", status: "APPROVED" },
      { id: "2", po_number: "PO-002", supplier_name: "B사", request_date: "2026-10-02", status: "PENDING_INBOUND" },
      { id: "3", po_number: "PO-003", supplier_name: "C사", request_date: "2026-10-03", status: "COMPLETED" },
      { id: "4", po_number: "PO-004", supplier_name: "D사", request_date: "2026-10-04", status: "CANCELLED" },
      { id: "5", po_number: "PO-005", supplier_name: "E사", request_date: "2026-10-05", status: "PENDING_APPROVAL" },
    ];

    const itemsByOrderId: Record<string, UnreceivedPOItemLike[]> = {
      "1": [{ item_name: "품목1", sku_code: "SKU-1", qty: 10, received_qty: 2 }],
      "2": [{ item_name: "품목2", sku_code: "SKU-2", qty: 5, received_qty: 0 }],
      "3": [{ item_name: "품목3", sku_code: "SKU-3", qty: 20, received_qty: 0 }],
      "4": [{ item_name: "품목4", sku_code: "SKU-4", qty: 15, received_qty: 0 }],
      "5": [{ item_name: "품목5", sku_code: "SKU-5", qty: 8, received_qty: 0 }],
    };

    const rows = buildUnreceivedRows(orders, itemsByOrderId);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.po_number)).toEqual(["PO-001", "PO-002"]);
  });

  it("완납(ordered === received)은 제외하고, 부분 입고(ordered > received)는 남은 잔량으로 포함한다", () => {
    const orders: UnreceivedOrderLike[] = [
      { id: "1", po_number: "PO-001", supplier_name: "공급처A", request_date: "2026-10-01", status: "APPROVED" },
    ];

    const itemsByOrderId: Record<string, UnreceivedPOItemLike[]> = {
      "1": [
        { item_name: "완납품목", sku_code: "S-1", qty: 10, received_qty: 10 },
        { item_name: "부분입고품목", sku_code: "S-2", qty: 15, received_qty: 7 },
        { item_name: "미입고품목", sku_code: "S-3", qty: 5, received_qty: 0 },
      ],
    };

    const rows = buildUnreceivedRows(orders, itemsByOrderId);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      po_number: "PO-001",
      supplier_name: "공급처A",
      request_date: "2026-10-01",
      item_name: "부분입고품목",
      sku_code: "S-2",
      ordered: 15,
      received: 7,
      remaining: 8,
    });
    expect(rows[1]).toEqual({
      po_number: "PO-001",
      supplier_name: "공급처A",
      request_date: "2026-10-01",
      item_name: "미입고품목",
      sku_code: "S-3",
      ordered: 5,
      received: 0,
      remaining: 5,
    });
  });

  it("qty 와 quantity 필드 혼용을 모두 올바르게 처리한다", () => {
    const orders: UnreceivedOrderLike[] = [
      { id: "1", po_number: "PO-001", supplier_name: "공급사", request_date: "2026-10-01", status: "APPROVED" },
    ];

    const itemsByOrderId: Record<string, UnreceivedPOItemLike[]> = {
      "1": [
        { item_name: "아이템A", sku_code: "SKU-A", qty: 20, received_qty: 5 },
        { item_name: "아이템B", sku_code: "SKU-B", quantity: 30, received_qty: 10 },
      ],
    };

    const rows = buildUnreceivedRows(orders, itemsByOrderId);
    expect(rows).toHaveLength(2);
    expect(rows[0].remaining).toBe(15);
    expect(rows[1].remaining).toBe(20);
  });

  it("발주일(request_date)이 오래된 순으로 정렬된다", () => {
    const orders: UnreceivedOrderLike[] = [
      { id: "3", po_number: "PO-003", supplier_name: "C사", request_date: "2026-10-10", status: "APPROVED" },
      { id: "1", po_number: "PO-001", supplier_name: "A사", request_date: "2026-09-15", status: "APPROVED" },
      { id: "2", po_number: "PO-002", supplier_name: "B사", request_date: "2026-10-01", status: "PENDING_INBOUND" },
    ];

    const itemsByOrderId: Record<string, UnreceivedPOItemLike[]> = {
      "1": [{ item_name: "품목1", sku_code: "S1", qty: 10, received_qty: 0 }],
      "2": [{ item_name: "품목2", sku_code: "S2", qty: 10, received_qty: 0 }],
      "3": [{ item_name: "품목3", sku_code: "S3", qty: 10, received_qty: 0 }],
    };

    const rows = buildUnreceivedRows(orders, itemsByOrderId);
    expect(rows.map((r) => r.po_number)).toEqual(["PO-001", "PO-002", "PO-003"]);
  });

  it("itemsByOrderId가 Map 인스턴스인 경우도 정상 동작한다", () => {
    const orders: UnreceivedOrderLike[] = [
      { id: "1", po_number: "PO-001", supplier_name: "A사", request_date: "2026-10-01", status: "APPROVED" },
    ];
    const map = new Map<string, UnreceivedPOItemLike[]>();
    map.set("1", [{ item_name: "품목1", sku_code: "S1", qty: 12, received_qty: 4 }]);

    const rows = buildUnreceivedRows(orders, map);
    expect(rows).toHaveLength(1);
    expect(rows[0].remaining).toBe(8);
  });
});
