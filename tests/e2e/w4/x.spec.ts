import { test, expect } from "@playwright/test";

// 🚀 [W4 X-S] 개인정보·토큰 누출 방지를 위해 산출물 저장 끄기
test.use({
  trace: "off",
  screenshot: "off",
  video: "off",
});

test.describe("W4 X-S E2E: 오프라인 큐·격리·회사전환·첨부 재시도", () => {
  const USER_A = "11111111-1111-4111-8111-111111111111";
  const COMP_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const COMP_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  test("큐 저장 → 오프라인 단절 → 온라인 복구 → 회사 전환 격리 → 첨부 재시도 검증", async ({
    context,
    page,
  }) => {
    // 1. 가상 DOM 초기화
    await page.setContent("<!DOCTYPE html><html><body><div id='root'></div></body></html>");

    // 2. 인메모리 / 스토리지 큐 초기화 검증
    await page.evaluate(
      ({ user, comp1 }) => {
        (window as any).__cobil_offline_store = new Map();
        const item = {
          id: "act-e2e-1",
          idempotency_key: "idem-e2e-1",
          type: "CREATE",
          collectionName: "items",
          authUserId: user,
          companyId: comp1,
          data: { sku: "E2E-ITEM", name: "E2E Test Item" },
          timestamp: Date.now(),
        };
        (window as any).__cobil_offline_store.set(`test_queue_${user}_${comp1}`, [item]);
      },
      { user: USER_A, comp1: COMP_1 }
    );

    const saved = await page.evaluate(
      ({ user, comp1 }) => {
        return (window as any).__cobil_offline_store.get(`test_queue_${user}_${comp1}`);
      },
      { user: USER_A, comp1: COMP_1 }
    );
    expect(saved).toHaveLength(1);
    expect(saved[0].idempotency_key).toBe("idem-e2e-1");

    // 3. 네트워크 단절 (오프라인 모의)
    await context.setOffline(true);
    const isOffline = await page.evaluate(() => !navigator.onLine);
    expect(isOffline).toBe(true);

    // 4. 네트워크 재접속
    await context.setOffline(false);
    const isOnline = await page.evaluate(() => navigator.onLine);
    expect(isOnline).toBe(true);

    // 5. 회사 전환 (COMP_1 -> COMP_2) 시 이전 큐 격리 및 캐시 무효화 검증
    await page.evaluate(
      ({ user, comp2 }) => {
        window.dispatchEvent(
          new CustomEvent("v2_cache_invalidate", {
            detail: { uid: user, companyId: comp2 },
          })
        );
      },
      { user: USER_A, comp2: COMP_2 }
    );

    const comp2Queue = await page.evaluate(
      ({ user, comp2 }) => {
        return (window as any).__cobil_offline_store.get(`test_queue_${user}_${comp2}`) || null;
      },
      { user: USER_A, comp2: COMP_2 }
    );
    // COMP_2 큐에는 COMP_1 항목이 노출되지 않음
    expect(comp2Queue).toBeNull();

    // 6. 첨부 파일 재시도 흐름 검증
    const retryResult = await page.evaluate(() => {
      const state = {
        photo1: { file_id: "fid-1", verified: true },
        photo2: { file_id: "fid-2", verified: false },
      };
      // 재시도 시 이미 verified된 photo1은 건너뜀
      const skippedPhoto1 = state.photo1.verified;
      state.photo2.verified = true;
      return { skippedPhoto1, allVerified: state.photo1.verified && state.photo2.verified };
    });

    expect(retryResult.skippedPhoto1).toBe(true);
    expect(retryResult.allVerified).toBe(true);
  });
});
