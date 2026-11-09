import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PendingAction } from "./types";
import {
  isValidUuid,
  normalizeUuid,
  sanitizeBranchParam,
  isActionInScope,
  isLegacyOrUnverifiedAction,
} from "./sessionScope";
import {
  getQueueStorageKey,
  loadQueueForScope,
  saveQueueForScope,
} from "./queueStore";

describe("w4_scope: 계정 및 회사 격리 검증", () => {
  const USER_A = "11111111-1111-4111-8111-111111111111";
  const COMP_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const USER_B = "22222222-2222-4222-8222-222222222222";
  const COMP_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const BRANCH_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  it("UUID 유효성 및 정규화(대소문자, 공백 등) 검증", () => {
    expect(isValidUuid(USER_A)).toBe(true);
    expect(isValidUuid(USER_A.toUpperCase())).toBe(true);
    expect(normalizeUuid(USER_A.toUpperCase())).toBe(USER_A.toLowerCase());
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(isValidUuid("")).toBe(false);
    expect(isValidUuid(null)).toBe(false);
    expect(isValidUuid(undefined)).toBe(false);
    expect(normalizeUuid("   " + USER_A + "   ")).toBe(USER_A.toLowerCase());
  });

  it("지점 파라미터 정제: HQ/ALL은 제외하고 유효한 UUID만 콤마로 연결", () => {
    expect(sanitizeBranchParam("HQ")).toBe(null);
    expect(sanitizeBranchParam("ALL")).toBe(null);
    expect(sanitizeBranchParam("")).toBe(null);
    expect(sanitizeBranchParam(null)).toBe(null);
    expect(sanitizeBranchParam(["HQ", BRANCH_UUID, "ALL"])).toBe(BRANCH_UUID);
    expect(sanitizeBranchParam(`HQ,%2C,${BRANCH_UUID},,ALL`)).toBe(BRANCH_UUID);
  });

  it("A계정/회사1 큐 항목은 B계정/회사2 스코프에서 격리(노출 및 전송 대상 제외)", () => {
    const actionA: PendingAction = {
      id: "act-a",
      type: "CREATE",
      collectionName: "items",
      data: { name: "Item A" },
      timestamp: Date.now(),
      authUserId: USER_A,
      companyId: COMP_1,
      branchId: BRANCH_UUID,
    };

    // A 스코프에서는 유효
    expect(isActionInScope(actionA, { authUserId: USER_A, companyId: COMP_1 })).toBe(true);
    // B계정/회사1 -> 격리
    expect(isActionInScope(actionA, { authUserId: USER_B, companyId: COMP_1 })).toBe(false);
    // A계정/회사2 -> 격리
    expect(isActionInScope(actionA, { authUserId: USER_A, companyId: COMP_2 })).toBe(false);
    // B계정/회사2 -> 격리
    expect(isActionInScope(actionA, { authUserId: USER_B, companyId: COMP_2 })).toBe(false);
  });

  it("과거 company_code만 있거나 UUID 없는 항목은 레거시/미검증으로 격리 판정", () => {
    const legacyAction: PendingAction = {
      id: "legacy-1",
      type: "CREATE",
      collectionName: "items",
      company_code: "COBIL_HQ",
      data: { name: "Legacy Item" },
      timestamp: Date.now(),
    };
    expect(isLegacyOrUnverifiedAction(legacyAction)).toBe(true);

    const validAction: PendingAction = {
      id: "valid-1",
      type: "CREATE",
      collectionName: "items",
      authUserId: USER_A,
      companyId: COMP_1,
      data: { name: "Valid Item" },
      timestamp: Date.now(),
    };
    expect(isLegacyOrUnverifiedAction(validAction)).toBe(false);
  });

  it("계정/회사별 분리된 스토리지 키 생성", () => {
    const keyA = getQueueStorageKey(USER_A, COMP_1);
    const keyB = getQueueStorageKey(USER_B, COMP_2);
    expect(keyA).toBe(`cobil_offline_sync_queue_${USER_A}_${COMP_1}`);
    expect(keyB).toBe(`cobil_offline_sync_queue_${USER_B}_${COMP_2}`);
    expect(keyA).not.toBe(keyB);
  });
});
