import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import BranchMultiSelect from "@/components/common/BranchMultiSelect";
import { toggleBranch } from "@/components/common/branchMultiSelect.logic";
import { sanitizeBranchParam } from "@/hooks/offline-sync/sessionScope";

let mockAuthUser: any = null;
let mockAuthLoading = false;

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ appUser: mockAuthUser, loading: mockAuthLoading }),
}));

vi.mock("@/contexts/LanguageContext", () => ({
  useLanguage: () => ({
    t: (k: string) => k,
    lang: "KO",
  }),
}));

vi.mock("@/hooks/useBranchList", () => ({
  useBranchList: () => ({
    branches: [
      { uid: "HQ", name: "본사" },
      { uid: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "강남지점" },
    ],
    loading: false,
  }),
}));

describe("w4_shared: SubscriptionGuard & BranchMultiSelect", () => {
  beforeEach(() => {
    cleanup();
    mockAuthLoading = false;
    mockAuthUser = null;
  });

  it("정상 구독 권리가 있는 사용자는 본문 내용을 정상 렌더", () => {
    mockAuthUser = {
      uid: "user-1",
      subscriptionStatus: "ACTIVE",
      activeModules: {
        finance: { status: "ACTIVE", expiresAt: "2099-12-31" },
      },
      moduleAccess: ["finance"],
    };

    render(
      <SubscriptionGuard moduleId="finance">
        <div data-testid="protected-content">회계 전표 화면</div>
      </SubscriptionGuard>
    );

    expect(screen.getByTestId("protected-content")).toBeDefined();
  });

  it("권리 없음, 만료, 또는 조회 실패 시 차단 메시지 렌더 (fail closed)", () => {
    // 1. 모듈 없음
    mockAuthUser = {
      uid: "user-2",
      subscriptionStatus: "ACTIVE",
      activeModules: {},
    };
    const { unmount } = render(
      <SubscriptionGuard moduleId="finance">
        <div data-testid="protected-content">회계 전표 화면</div>
      </SubscriptionGuard>
    );
    expect(screen.queryByTestId("protected-content")).toBeNull();
    expect(screen.getByText("auth.subscriptionRequired")).toBeDefined();
    unmount();

    // 2. 만료
    mockAuthUser = {
      uid: "user-3",
      subscriptionStatus: "ACTIVE",
      activeModules: {
        finance: { status: "ACTIVE", expiresAt: "2020-01-01" },
      },
      moduleAccess: ["finance"],
    };
    const r2 = render(
      <SubscriptionGuard moduleId="finance">
        <div data-testid="protected-content">회계 전표 화면</div>
      </SubscriptionGuard>
    );
    expect(screen.queryByTestId("protected-content")).toBeNull();
    r2.unmount();

    // 3. 유저 null (조회 실패)
    mockAuthUser = null;
    const r3 = render(
      <SubscriptionGuard moduleId="finance">
        <div data-testid="protected-content">회계 전표 화면</div>
      </SubscriptionGuard>
    );
    expect(screen.queryByTestId("protected-content")).toBeNull();
    r3.unmount();
  });

  it("BranchMultiSelect / sessionScope: sanitizeBranchParam 정제 및 토글 검증", () => {
    const BRANCH_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    // HQ만 선택된 경우 전체 보기 -> null
    expect(sanitizeBranchParam(["HQ"])).toBeNull();
    // HQ와 지점 UUID가 섞인 경우 -> 지점 UUID만 추출
    expect(sanitizeBranchParam(["HQ", BRANCH_UUID])).toBe(BRANCH_UUID);
    // 빈 배열 -> null
    expect(sanitizeBranchParam([])).toBeNull();

    // 토글 테스트
    const added = toggleBranch([], BRANCH_UUID, true);
    expect(added).toEqual([BRANCH_UUID]);
    const removed = toggleBranch(added, BRANCH_UUID, false);
    expect(removed).toEqual([]);
  });
});
