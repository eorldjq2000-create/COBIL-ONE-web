/* eslint-disable no-restricted-syntax -- testing legacy schema fallback (updatedAt) */
import { describe, it, expect } from "vitest";
import {
  applySchemaMigrations,
  resolveServerTs,
  isServerNewer,
  classifyQueuedAction,
  retryDecision,
  remapTempIds,
  SEVEN_DAYS_MS,
} from "./flushClassify.logic";
import type { PendingAction } from "./types";

describe("applySchemaMigrations", () => {
  it("버전 없음 → 1에서 시작해 최신 버전까지 마이그레이션 적용", () => {
    const action: PendingAction = {
      id: "a1", type: "CREATE", collectionName: "items", data: { name: "item1" }, timestamp: 1000,
    };
    expect(applySchemaMigrations(action)).toEqual({
      name: "item1", app_version: 2, migrated_from_v1: true,
    });
  });

  it("현재 버전(2)은 원본 그대로 반환", () => {
    const data = { name: "item2", app_version: 2 };
    const action: PendingAction = {
      id: "a2", type: "CREATE", collectionName: "items", data, app_schema_version: 2, timestamp: 1000,
    };
    expect(applySchemaMigrations(action)).toBe(data);
  });

  it("미래 버전(3)은 무변경 원본 반환", () => {
    const data = { name: "item3", app_version: 3 };
    const action: PendingAction = {
      id: "a3", type: "CREATE", collectionName: "items", data, app_schema_version: 3, timestamp: 1000,
    };
    expect(applySchemaMigrations(action)).toBe(data);
  });

  it("입력 data 불변(mutation 방지)", () => {
    const originalData = { name: "immutable" };
    const action: PendingAction = {
      id: "a4", type: "CREATE", collectionName: "items", data: { ...originalData }, timestamp: 1000,
    };
    applySchemaMigrations(action);
    expect(action.data).toEqual(originalData);
    expect(action.data.migrated_from_v1).toBeUndefined();
  });
});

describe("resolveServerTs", () => {
  it("서버 시각 우선순위 3단 (updatedAt > updated_at > created_at)", () => {
    const all = {
      updatedAt: "2026-10-09T03:00:00.000Z",
      updated_at: "2026-10-09T02:00:00.000Z",
      created_at: "2026-10-09T01:00:00.000Z",
    };
    expect(resolveServerTs(all)).toBe(new Date(all.updatedAt).getTime());

    const withoutUpdatedAt = {
      updated_at: "2026-10-09T02:00:00.000Z",
      created_at: "2026-10-09T01:00:00.000Z",
    };
    expect(resolveServerTs(withoutUpdatedAt)).toBe(new Date(withoutUpdatedAt.updated_at).getTime());

    const onlyCreatedAt = { created_at: "2026-10-09T01:00:00.000Z" };
    expect(resolveServerTs(onlyCreatedAt)).toBe(new Date(onlyCreatedAt.created_at).getTime());
  });

  it("Timestamp 모양({ toMillis }) 및 문자열 지원", () => {
    expect(resolveServerTs({ updatedAt: { toMillis: () => 1700000000123 } })).toBe(1700000000123);
    expect(resolveServerTs({ updated_at: "2026-10-09T00:00:00.000Z" })).toBe(
      new Date("2026-10-09T00:00:00.000Z").getTime()
    );
  });

  it("필드 없음 또는 잘못된 문자열은 0 반환", () => {
    expect(resolveServerTs({})).toBe(0);
    expect(resolveServerTs(null)).toBe(0);
    expect(resolveServerTs({ updatedAt: "not-a-valid-date" })).toBe(0);
  });
});

describe("isServerNewer", () => {
  it("여유 1000ms 경계 (+1000 충돌 아님, +1001 충돌)", () => {
    const actionTs = 10000;
    expect(isServerNewer(11000, actionTs, 1000)).toBe(false);
    expect(isServerNewer(11001, actionTs, 1000)).toBe(true);
    expect(isServerNewer(10999, actionTs, 1000)).toBe(false);
  });

  it("serverTs가 NaN이면 0으로 정규화", () => {
    expect(isServerNewer(NaN, 10000)).toBe(false);
  });
});

describe("classifyQueuedAction", () => {
  const now = 1000000000000;
  const baseAction: PendingAction = {
    id: "act1", type: "CREATE", collectionName: "items", data: {}, timestamp: now,
  };

  it("7일 정확한 경계 (> 7일 초과 시 EXPIRED_REVIEW)", () => {
    const exact7Days: PendingAction = { ...baseAction, timestamp: now - SEVEN_DAYS_MS };
    expect(classifyQueuedAction(exact7Days, now, new Set())).toBe("SEND");

    const over7Days: PendingAction = { ...baseAction, timestamp: now - SEVEN_DAYS_MS - 1 };
    expect(classifyQueuedAction(over7Days, now, new Set())).toBe("EXPIRED_REVIEW");
  });

  it("분류 5종 각각", () => {
    const emptySet = new Set<string>();
    expect(classifyQueuedAction({ ...baseAction, timestamp: now - SEVEN_DAYS_MS - 10 }, now, emptySet)).toBe("EXPIRED_REVIEW");
    expect(classifyQueuedAction({ ...baseAction, requiresManualReview: true }, now, emptySet)).toBe("MANUAL_REVIEW");
    expect(classifyQueuedAction({ ...baseAction, docId: "orphan1" }, now, new Set(["orphan1"]))).toBe("ORPHAN");
    expect(classifyQueuedAction({ ...baseAction, data: { parent: "orphan2" } }, now, new Set(["orphan2"]))).toBe("ORPHAN");
    expect(classifyQueuedAction({ ...baseAction, _flushedAt: now - 100 }, now, emptySet)).toBe("ALREADY_FLUSHED");
    expect(classifyQueuedAction(baseAction, now, emptySet)).toBe("SEND");
  });

  it("순서 검증 (7일 초과이면서 고아면 EXPIRED_REVIEW)", () => {
    const expiredOrphan: PendingAction = {
      ...baseAction, docId: "orphan_id", timestamp: now - SEVEN_DAYS_MS - 10,
    };
    expect(classifyQueuedAction(expiredOrphan, now, new Set(["orphan_id"]))).toBe("EXPIRED_REVIEW");
  });
});

describe("retryDecision", () => {
  const action: PendingAction = { id: "a1", type: "UPDATE", collectionName: "items", data: {}, timestamp: 1000 };

  it("영구 오류 4종은 즉시 DLQ_PERMANENT", () => {
    const codes = ["permission-denied", "not-found", "invalid-argument", "unauthenticated"];
    for (const code of codes) {
      expect(retryDecision(action, code)).toEqual({ kind: "DLQ_PERMANENT", retryCount: 0 });
    }
  });

  it("재시도 4→5 에서 DLQ_MAX_RETRIES, 3→4 RETRY", () => {
    expect(retryDecision({ ...action, retryCount: 3 }, "unavailable")).toEqual({
      kind: "RETRY", retryCount: 4,
    });
    expect(retryDecision({ ...action, retryCount: 4 }, "unavailable")).toEqual({
      kind: "DLQ_MAX_RETRIES", retryCount: 5,
    });
  });
});

describe("remapTempIds", () => {
  it("temp id 치환 (docId, 얕은 data 값, 여러 개, 중첩 객체 불변)", () => {
    const queue: PendingAction[] = [
      {
        id: "1", type: "UPDATE", collectionName: "items", docId: "temp_abc",
        data: { refId: "temp_abc", nested: { parent: "temp_abc" } }, timestamp: 1000,
      },
      {
        id: "2", type: "UPDATE", collectionName: "items", docId: "other_id",
        data: { link: "temp_abc" }, timestamp: 1000,
      },
    ];

    remapTempIds(queue, "temp_abc", "real_123");

    expect(queue[0].docId).toBe("real_123");
    expect(queue[0].data.refId).toBe("real_123");
    expect(queue[0].data.nested.parent).toBe("temp_abc");
    expect(queue[1].docId).toBe("other_id");
    expect(queue[1].data.link).toBe("real_123");
  });
});
