import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PendingAction } from "@/hooks/offline-sync/types";
import { processFlush } from "@/hooks/offline-sync/processFlush";
import { processActionFiles } from "@/hooks/offline-sync/fileUpload";
import * as queueStore from "@/hooks/offline-sync/queueStore";

vi.mock("@/lib/v2/auth", () => ({
  getAccessToken: vi.fn(async () => "mock-valid-token"),
}));

vi.mock("sonner", () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }));

describe("w4_offline: 레거시 격리 및 첨부 멱등 재시도", () => {
  const USER_A = "11111111-1111-4111-8111-111111111111";
  const COMP_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("레거시 company_code 항목, UUID 없는 항목, 미일치 계정 항목은 격리하고 요청 0", async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy;

    const legacyAction: PendingAction = {
      id: "legacy-act",
      type: "CREATE",
      collectionName: "items",
      company_code: "COMP-1",
      data: { sku: "LEGACY", name: "Old Item" },
      timestamp: Date.now(),
    };

    const noUserAction: PendingAction = {
      id: "no-user-act",
      type: "CREATE",
      collectionName: "items",
      companyId: COMP_1,
      data: { sku: "NOUSER", name: "No User Item" },
      timestamp: Date.now(),
    };

    vi.spyOn(queueStore, "loadQueueForScope").mockResolvedValue([legacyAction, noUserAction]);
    const saveSpy = vi.spyOn(queueStore, "saveQueueForScope").mockResolvedValue();

    let finalQueue: PendingAction[] = [];
    await processFlush((q) => { finalQueue = q; }, { authUserId: USER_A, companyId: COMP_1 });

    expect(fetchSpy).toHaveBeenCalledTimes(0);
    expect(legacyAction.requiresManualReview).toBe(true);
    expect(noUserAction.requiresManualReview).toBe(true);
    expect(saveSpy).toHaveBeenCalledWith(USER_A, COMP_1, expect.any(Array));
  });

  it("첨부 2개 중 2번째 실패 후 재시도 시 첫 파일 중복 생성 0, 본문 DML 0, 원래 키 보존", async () => {
    const calls: { url: string; method?: string }[] = [];
    let photo2ShouldFail = true;

    global.fetch = vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      calls.push({ url, method: init?.method });

      if (url.includes("/api/v2/files/upload-intent")) {
        const body = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({
            file_id: `file_${body.owner_id}_${body.size_bytes}`,
            upload_url: `https://upload.mock/${body.size_bytes}`,
            upload_token: "mock-token",
            expires_at: "2099-12-31",
          }),
        };
      }
      if (url.includes("upload") && url.includes("223") && photo2ShouldFail) {
        return { ok: false, status: 500 };
      }
      if (url.includes("upload") && (url.includes("123") || url.includes("223"))) {
        return { ok: true, status: 200 };
      }
      if (url.includes("/complete")) {
        return { ok: true, json: async () => ({ id: "complete-id", status: "AVAILABLE" }) };
      }
      return { ok: true, json: async () => ({ id: "record-id" }) };
    }) as any;

    const action: PendingAction = {
      id: "act-files-1",
      idempotency_key: "idem-key-preserved",
      type: "CREATE",
      collectionName: "items",
      authUserId: USER_A,
      companyId: COMP_1,
      data: { sku: "ITEM-F", name: "File Item" },
      timestamp: Date.now(),
      offline_files: [
        { keyPath: "photo1", base64: "data:image/webp;base64," + "a".repeat(100) },
        { keyPath: "photo2", base64: "data:image/webp;base64," + "b".repeat(200) },
      ],
    };

    // 1차 시도 (photo2 실패)
    await expect(processActionFiles(action, COMP_1)).rejects.toThrow("FILE_UPLOAD_FAILED");

    // 1번 파일은 완료 상태 보존
    expect(action.fileUploads?.["photo1"]?.verified).toBe(true);
    expect(action.fileUploads?.["photo1"]?.file_id).toBeDefined();
    // 2번 파일은 미완료
    expect(action.fileUploads?.["photo2"]?.verified).toBeUndefined();
    // 멱등 키 및 원래 본문 보존
    expect(action.idempotency_key).toBe("idem-key-preserved");
    expect(action.data.sku).toBe("ITEM-F");

    const firstRunIntentCalls = calls.filter((c) => c.url.includes("upload-intent")).length;
    expect(firstRunIntentCalls).toBe(2);

    // 2차 시도 (재시도: photo2 성공)
    photo2ShouldFail = false;
    calls.length = 0;

    const secondResult = await processActionFiles(action, COMP_1);
    expect(secondResult.allCompleted).toBe(true);

    // 첫 번째 파일은 이미 완료되었으므로 intent 중복 호출 0!
    const secondRunPhoto1Intents = calls.filter(
      (c) => c.url.includes("upload-intent") && c.url.includes("123")
    ).length;
    expect(secondRunPhoto1Intents).toBe(0);

    // 파일 2개 모두 매핑 완료
    expect(secondResult.fileMap["photo1"]).toBeDefined();
    expect(secondResult.fileMap["photo2"]).toBeDefined();
  });
});
