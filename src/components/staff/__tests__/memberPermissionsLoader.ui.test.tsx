import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/v2/client", () => ({ v2Fetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { v2Fetch } from "@/lib/v2/client";
import { useMemberPermissionsLoader, type PermissionsLoadState } from "@/hooks/staff-management/memberPermissionsApi";
import type { StaffUser } from "@/hooks/staff-management/types";

const CID = "11111111-1111-4111-8111-111111111111";
const MID_A = "22222222-2222-4222-8222-222222222222";
const MID_B = "33333333-3333-4333-8333-333333333333";
const staff = (uid: string, member_id: string | null) =>
  ({ uid, user_name: uid, email: `${uid}@x.kr`, role: "staff", member_id }) as StaffUser;

describe("useMemberPermissionsLoader 첫 렌더 상태 (PGR117, 작업목록 17)", () => {
  beforeEach(() => { vi.mocked(v2Fetch).mockReset(); });

  it("직원을 처음 연 첫 렌더부터 읽는 중이고, 다른 직원으로 바꾼 첫 렌더도 읽는 중이다", async () => {
    vi.mocked(v2Fetch).mockImplementation(async (url: string) => {
      if (url.includes(MID_A)) return { permissions: { canViewSales: true } } as never;
      return new Promise(() => {}) as never;
    });
    const setPerms = vi.fn();
    const seen: PermissionsLoadState[] = [];
    const { rerender } = renderHook(({ u }: { u: StaffUser }) => {
      const state = useMemberPermissionsLoader(u, CID, setPerms);
      seen.push(state);
      return state;
    }, { initialProps: { u: staff("u-a", MID_A) } });
    expect(seen[0]).toBe("loading");
    await waitFor(() => expect(seen[seen.length - 1]).toBe("ready"));

    const mark = seen.length;
    rerender({ u: staff("u-b", MID_B) });
    expect(seen[mark]).toBe("loading");
    expect(seen.slice(mark)).not.toContain("ready");
  });

  it("member_id 가 없는 직원은 첫 렌더부터 ready 다", () => {
    const seen: PermissionsLoadState[] = [];
    const user = staff("u-c", null);
    const setPerms = vi.fn();
    renderHook(() => {
      const state = useMemberPermissionsLoader(user, CID, setPerms);
      seen.push(state);
      return state;
    });
    expect(seen[0]).toBe("ready");
    expect(vi.mocked(v2Fetch)).not.toHaveBeenCalled();
  });
});
