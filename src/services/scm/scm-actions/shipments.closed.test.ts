import { describe, expect, it, vi } from "vitest";
import { handleCreateShipment, handleConfirmShipment } from "./shipments";
import type { ScmActionContext } from "./types";

describe("LG8 - 옛 출하 경로 차단 (shipments.closed)", () => {
  const EXPECTED_ERROR_MESSAGE =
    '옛 출하 경로는 종료되었습니다. 출하 지시는 "신규 출하 지시" 화면, 출하 확정·배송 완료는 출하 대장 버튼을 사용하세요.';

  it("handleCreateShipment는 DB 접근 0회 및 409 USE_CANONICAL_FLOW를 반환한다", async () => {
    const mockRunTransaction = vi.fn();
    const mockCollection = vi.fn();

    const context: ScmActionContext = {
      payload: {
        shipmentData: { order_id: "PO_TEST_001" },
        items: [{ item_id: "ITEM_001", qty: 10 }],
      },
      companyRef: {
        collection: mockCollection,
      },
      adminDb: {
        runTransaction: mockRunTransaction,
      },
      uid: "test-user-1",
      company_code: "COMP_A",
    };

    const res = await handleCreateShipment(context);
    expect(res.status).toBe(409);

    const body = await res.json();
    expect(body).toEqual({
      error: EXPECTED_ERROR_MESSAGE,
      code: "USE_CANONICAL_FLOW",
    });

    expect(mockRunTransaction).toHaveBeenCalledTimes(0);
    expect(mockCollection).toHaveBeenCalledTimes(0);
  });

  it("handleConfirmShipment는 DB 접근 0회 및 409 USE_CANONICAL_FLOW를 반환한다", async () => {
    const mockRunTransaction = vi.fn();
    const mockCollection = vi.fn();

    const context: ScmActionContext = {
      payload: {
        shipmentId: "SHIP_TEST_001",
        lcNumber: "LC_TEST_001",
        warehouseId: "WH_TEST_001",
      },
      companyRef: {
        collection: mockCollection,
      },
      adminDb: {
        runTransaction: mockRunTransaction,
      },
      uid: "test-user-1",
      company_code: "COMP_A",
    };

    const res = await handleConfirmShipment(context);
    expect(res.status).toBe(409);

    const body = await res.json();
    expect(body).toEqual({
      error: EXPECTED_ERROR_MESSAGE,
      code: "USE_CANONICAL_FLOW",
    });

    expect(mockRunTransaction).toHaveBeenCalledTimes(0);
    expect(mockCollection).toHaveBeenCalledTimes(0);
  });
});
