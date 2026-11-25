// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setAuthProviderForTest } from "@/lib/v2/auth";
import { fakeAuth, jsonResponse } from "@/lib/v2/__tests__/fixtures";
import type { UserPermissions } from "@/contexts/AuthContext";
import type { StaffUser } from "../types";
import {
  saveLegacyCustomPermissions,
  saveMemberPermissions,
  useMemberPermissionsLoader,
} from "../memberPermissionsApi";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useMemberPermissionsLoader & B-11 permissions API", () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it("B-17: stays loading on first render after switching selectedMemberId or companyId until resolved", async () => {
    const d1 = deferred<Response>();
    const d2 = deferred<Response>();
    const d3 = deferred<Response>();
    fetchMock
      .mockReturnValueOnce(d1.promise)
      .mockReturnValueOnce(d2.promise)
      .mockReturnValueOnce(d3.promise);

    const setPerms = vi.fn();
    const user1: StaffUser = {
      uid: "emp-1",
      user_name: "Kim",
      email: "kim@test.local",
      role: "staff",
      member_id: "m1",
    };
    const user2: StaffUser = {
      uid: "emp-2",
      user_name: "Lee",
      email: "lee@test.local",
      role: "staff",
      member_id: "m2",
    };

    const { result, rerender } = renderHook(
      ({ user, cid }: { user: StaffUser | null; cid: string }) =>
        useMemberPermissionsLoader(user, cid, setPerms as React.Dispatch<React.SetStateAction<UserPermissions>>),
      { initialProps: { user: user1, cid: "c1" } },
    );

    expect(result.current).toBe("loading");

    await act(async () => {
      d1.resolve(jsonResponse({ permissions: { canViewSales: true }, allowedBranches: ["본사"] }));
    });
    await waitFor(() => expect(result.current).toBe("ready"));
    expect(setPerms).toHaveBeenLastCalledWith({ canViewSales: true, allowedBranches: ["본사"] });

    rerender({ user: user2, cid: "c1" });
    expect(result.current).toBe("loading");

    await act(async () => {
      d2.resolve(jsonResponse({ permissions: { canViewHR: true }, allowedBranches: ["강남점"] }));
    });
    await waitFor(() => expect(result.current).toBe("ready"));
    expect(setPerms).toHaveBeenLastCalledWith({ canViewHR: true, allowedBranches: ["강남점"] });

    rerender({ user: user2, cid: "c2" });
    expect(result.current).toBe("loading");

    await act(async () => {
      d3.resolve(jsonResponse({ permissions: { canViewFinance: true }, allowedBranches: [] }));
    });
    await waitFor(() => expect(result.current).toBe("ready"));
  });

  it("B-11: saveMemberPermissions sends allowedBranches when present and omits when undefined", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ ok: true }));

    await saveMemberPermissions("m1", "c1", {
      canViewSales: true,
      canViewHR: false,
      allowedBranches: ["본사", "강남점"],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, initWithBranches] = fetchMock.mock.calls[0];
    expect(JSON.parse(initWithBranches?.body as string)).toEqual({
      canViewSales: true,
      allowedBranches: ["본사", "강남점"],
    });

    await saveMemberPermissions("m1", "c1", {
      canViewSales: true,
      canViewHR: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, initWithoutBranches] = fetchMock.mock.calls[1];
    expect(JSON.parse(initWithoutBranches?.body as string)).toEqual({
      canViewSales: true,
    });
  });

  it("B-11: saveLegacyCustomPermissions never falls back to /api/hr/staff when v2 PATCH fails", async () => {
    const apiFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse({ error: { message: "v2 failed" } }, 400),
    );
    const callApi = vi.fn();
    const user: StaffUser = {
      uid: "emp-9",
      user_name: "Park",
      email: "park@test.local",
      role: "staff",
      member_id: null,
      row_version: 2,
    };

    await expect(
      saveLegacyCustomPermissions(apiFetch as never, callApi, user, { canViewSales: true }),
    ).rejects.toThrow();

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/v2/r/employees/emp-9",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(callApi).not.toHaveBeenCalled();
  });
});
