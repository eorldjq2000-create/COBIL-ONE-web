import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/v2/client", () => ({
  v2Fetch: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

import { v2Fetch } from "@/lib/v2/client";
import {
  memberPermissionsPath,
  permissionSaveErrorMessage,
  saveMemberPermissions,
  toMemberPermissionPayload,
} from "./memberPermissionsApi";

describe("memberPermissionsApi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("참인 아는 키만 보낸다", () => {
    expect(
      toMemberPermissionPayload({
        canViewSales: true,
        canWriteFinance: false,
        canViewHR: undefined,
        allowedBranches: ["a"],
        canManagePermissions: true,
        canManageSettings: true,
        junkKey: true,
        canWritePurchase: true,
      }),
    ).toEqual({
      canViewSales: true,
      canWritePurchase: true,
    });
  });

  it("null 이면 빈 객체", () => {
    expect(toMemberPermissionPayload(null)).toEqual({});
  });

  it("경로는 회원 id 를 인코딩한다", () => {
    expect(memberPermissionsPath("a/b")).toBe("/api/v2/members/a%2Fb/permissions");
  });

  it("저장은 PUT 과 회사 id 를 보낸다", async () => {
    vi.mocked(v2Fetch).mockResolvedValueOnce({} as never);
    await saveMemberPermissions("m1", "c1", { canViewSales: true, canViewHR: false });
    expect(v2Fetch).toHaveBeenCalledTimes(1);
    expect(v2Fetch).toHaveBeenCalledWith("/api/v2/members/m1/permissions", {
      method: "PUT",
      companyId: "c1",
      body: JSON.stringify({ canViewSales: true }),
    });
  });

  it("오류 문구", () => {
    expect(
      permissionSaveErrorMessage(new Error("회사 대표 계정만 직원 권한을 바꿀 수 있습니다")),
    ).toBe("저장 실패: 회사 대표 계정만 직원 권한을 바꿀 수 있습니다");
    expect(permissionSaveErrorMessage("x")).toBe("저장 실패");
  });
});
