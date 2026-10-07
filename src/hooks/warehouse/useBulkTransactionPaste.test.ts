import { beforeEach, describe, expect, it, vi } from "vitest";
import { useBulkTransactionPaste } from "./useBulkTransactionPaste";
import { toast } from "sonner";

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return { ...actual, useState: <T>(init: T) => [init, vi.fn()], useCallback: <T extends (...args: unknown[]) => unknown>(fn: T) => fn, useRef: <T>(init: T) => ({ current: init }) };
});

const mockGetDocs = vi.fn();
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((...args: unknown[]) => args.join("/")),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
}));

vi.mock("@/lib/firebase", () => ({
  db: {},
  auth: { currentUser: { getIdToken: vi.fn().mockResolvedValue("mock-token") } },
}));

vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

describe("useBulkTransactionPaste", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("'all' 창고 선택 시 API 호출 없이 창고 선택 안내 토스트", async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "all" });
    await handleBulkPaste([{ item_name: "자재1", quantity: 1, type: "IN" }]);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("붙여넣기 전에 창고를 선택하세요");
  });

  it("201행 초과 시 API 호출 없이 200행 제한 안내 토스트", async () => {
    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "wh-1" });
    const rows = Array.from({ length: 201 }, () => ({ item_name: "자재1", quantity: 1, type: "IN" }));
    await handleBulkPaste(rows);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("한 번에 200행까지 붙여넣을 수 있습니다");
  });

  it("구분 '입고'·'OUT'·'' 혼합 시 빈 구분 행만 건너뜀", async () => {
    mockGetDocs.mockResolvedValueOnce({ docs: [{ id: "i1", data: () => ({ item_name: "자재A" }) }] });
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });

    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "wh-1" });
    await handleBulkPaste([
      { item_name: "자재A", quantity: 1, type: "입고" },
      { item_name: "자재A", quantity: 1, type: "" },
      { item_name: "자재A", quantity: 1, type: "OUT" },
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const b1 = JSON.parse(mockFetch.mock.calls[0][1].body);
    const b2 = JSON.parse(mockFetch.mock.calls[1][1].body);
    expect(b1.type).toBe("IN");
    expect(b2.type).toBe("OUT");
  });

  it("수량 1.5, 0, -3 등 정수가 아닌 행은 건너뜀", async () => {
    mockGetDocs.mockResolvedValueOnce({ docs: [{ id: "i1", data: () => ({ item_name: "자재A" }) }] });

    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "wh-1" });
    await handleBulkPaste([
      { item_name: "자재A", quantity: 1.5, type: "IN" },
      { item_name: "자재A", quantity: 0, type: "IN" },
      { item_name: "자재A", quantity: -3, type: "IN" },
    ]);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("건너뜀 3"));
  });

  it("이름 없는 품목 및 중복 품목명은 건너뜀 (자동 생성 0)", async () => {
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        { id: "i1", data: () => ({ item_name: "자재A" }) },
        { id: "i2", data: () => ({ item_name: "중복자재" }) },
        { id: "i3", data: () => ({ item_name: "중복자재" }) },
      ],
    });

    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "wh-1" });
    await handleBulkPaste([
      { item_name: "없는자재", quantity: 1, type: "IN" },
      { item_name: "중복자재", quantity: 1, type: "IN" },
    ]);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("건너뜀 2"));
  });

  it("정상 3행 순차 POST, 행 순서 보장, 독립 idempotencyKey, 정확한 페이로드", async () => {
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        { id: "i1", data: () => ({ item_name: "자재1" }) },
        { id: "i2", data: () => ({ item_name: "자재2", sku_code: "SKU-2" }) },
        { id: "i3", data: () => ({ item_name: "자재3" }) },
      ],
    });
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });

    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "wh-1" });
    await handleBulkPaste([
      { item_name: "자재1", quantity: 5, type: "입고", target: "현장A", memo: "메모A" },
      { item_name: "자재2", quantity: 2, type: "출고", target: "현장B" },
      { item_name: "자재3", quantity: 10, type: "IN" },
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(3);

    const b1 = JSON.parse(mockFetch.mock.calls[0][1].body);
    const b2 = JSON.parse(mockFetch.mock.calls[1][1].body);
    const b3 = JSON.parse(mockFetch.mock.calls[2][1].body);

    expect(b1.listId).toBe("wh-1");
    expect(b1.type).toBe("IN");
    expect(b1.qty).toBe(5);
    expect(b1.item.item_id).toBe("i1");
    expect(b1.memo).toBe("현장A / 메모A");

    expect(b2.listId).toBe("wh-1");
    expect(b2.type).toBe("OUT");
    expect(b2.qty).toBe(2);
    expect(b2.item.item_id).toBe("i2");
    expect(b2.item.sku_code).toBe("SKU-2");
    expect(b2.memo).toBe("현장B");

    expect(b3.listId).toBe("wh-1");
    expect(b3.type).toBe("IN");
    expect(b3.qty).toBe(10);
    expect(b3.item.item_id).toBe("i3");
    expect(b3.memo).toBe("엑셀 붙여넣기");

    const keys = new Set([b1.idempotencyKey, b2.idempotencyKey, b3.idempotencyKey]);
    expect(keys.size).toBe(3);
  });

  it("2번째 행 INSUFFICIENT_STOCK 시 3번째 계속 진행 및 요약 저장 2 · 실패 1", async () => {
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        { id: "i1", data: () => ({ item_name: "자재1" }) },
        { id: "i2", data: () => ({ item_name: "자재2" }) },
        { id: "i3", data: () => ({ item_name: "자재3" }) },
      ],
    });
    mockFetch
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({ success: false, code: "INSUFFICIENT_STOCK", error: "재고가 부족합니다." }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) });

    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "wh-1" });
    await handleBulkPaste([
      { item_name: "자재1", quantity: 1, type: "IN" },
      { item_name: "자재2", quantity: 50, type: "OUT" },
      { item_name: "자재3", quantity: 2, type: "IN" },
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(toast.info).toHaveBeenCalledWith(expect.stringMatching(/저장\s*2.*실패\s*1/));
  });

  it("진행 중 재호출 시 무시", async () => {
    mockGetDocs.mockResolvedValueOnce({ docs: [{ id: "i1", data: () => ({ item_name: "자재1" }) }] });
    let resolveFetch: (val: unknown) => void;
    mockFetch.mockReturnValueOnce(new Promise((resolve) => { resolveFetch = resolve; }));

    const { handleBulkPaste } = useBulkTransactionPaste({ company_code: "C1", selectedListId: "wh-1" });
    const p1 = handleBulkPaste([{ item_name: "자재1", quantity: 1, type: "IN" }]);
    const p2 = handleBulkPaste([{ item_name: "자재1", quantity: 1, type: "IN" }]);

    await p2;
    resolveFetch!({ ok: true, json: async () => ({ success: true }) });
    await p1;

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
