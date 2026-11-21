import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const CID = "11111111-1111-4111-8111-111111111111";
const MID = "22222222-2222-4222-8222-222222222222";
const ROW = { id: "emp-1", name: "홍길동", status: "ACTIVE", member_id: MID, row_version: 3 };
const AUTH_VALUE = { appUser: { uid: "u-admin", company_code: "COMP_A", company_id: CID }, me: { currentCompanyId: CID, memberships: [] } };
const apiFetchMock = vi.fn(async () => new Response(JSON.stringify({ profile: { branches: [] } }), { status: 200 }));

vi.mock("@/lib/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => ({})), query: vi.fn(() => ({})), where: vi.fn(() => ({})), doc: vi.fn(() => ({})),
  onSnapshot: vi.fn((...args: any[]) => {
    const callback = args.find((a) => typeof a === "function");
    if (callback) callback({ docs: [] });
    return vi.fn();
  }),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => AUTH_VALUE, RankWeight: { 대표: 100, 사원: 10 } }));
vi.mock("@/lib/v2/client", () => ({ v2Fetch: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ useApiClient: () => apiFetchMock }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/audit/accessBeacon", () => ({ logPiiView: vi.fn() }));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (k: string) => k }) }));

import { toast } from "sonner";
import { v2Fetch } from "@/lib/v2/client";
import { V2Error } from "@/lib/v2/errors";
import { useStaffManagement } from "@/hooks/useStaffManagement";
import { StaffEditModal } from "@/components/staff/StaffEditModal";

function mockV2(opts: { row?: Record<string, unknown>; getErr?: V2Error; putErr?: V2Error } = {}) {
  const row = opts.row ?? ROW;
  vi.mocked(v2Fetch).mockImplementation(async (url: string, init?: { method?: string }) => {
    if (url.startsWith("/api/v2/r/employees")) return { rows: [row] } as never;
    if (url.startsWith("/api/v2/members/") && !init?.method) {
      if (opts.getErr) throw opts.getErr;
      return { permissions: { canViewSales: true, canViewHR: false } } as never;
    }
    if (url.startsWith("/api/v2/members/") && init?.method === "PUT") {
      if (opts.putErr) throw opts.putErr;
      return { permissions: {}, granted: 1, revoked: 0 } as never;
    }
    return {} as never;
  });
}

async function renderAndSelect() {
  const hook = renderHook(() => useStaffManagement());
  await waitFor(() => expect(hook.result.current.staff.length).toBe(1));
  act(() => {
    hook.result.current.setSelectedPermissionsUser(hook.result.current.staff[0]);
  });
  return hook;
}

describe("useStaffManagement v2 permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockV2();
  });

  it("로그인 계정이 있는 직원을 고르면 서버 권한을 읽어 참인 키만 보인다", async () => {
    const { result } = await renderAndSelect();
    await waitFor(() => {
      expect(v2Fetch).toHaveBeenCalledWith(`/api/v2/members/${MID}/permissions`, expect.objectContaining({ companyId: CID }));
      expect(result.current.customPermissions).toEqual({ canViewSales: true });
    });
  });

  it("로그인 계정이 있는 직원은 서버 PUT 만으로 저장 성공이고 옛 경로를 부르지 않는다", async () => {
    const { result } = await renderAndSelect();
    await waitFor(() => expect(result.current.customPermissions).toEqual({ canViewSales: true }));

    await act(async () => { await result.current.handleSavePermissions(); });

    expect(v2Fetch).toHaveBeenCalledWith(`/api/v2/members/${MID}/permissions`, {
      method: "PUT",
      companyId: CID,
      body: JSON.stringify({ canViewSales: true }),
    });
    expect(apiFetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/api/v2/r/employees/emp-1"), expect.anything());
    expect(apiFetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/api/hr/staff"), expect.anything());
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    expect(result.current.selectedPermissionsUser).toBeNull();
  });

  it("서버 저장이 거부되면 서버 문구를 보이고 옛 경로를 타지 않는다", async () => {
    mockV2({ putErr: new V2Error(403, "OWNER_REQUIRED", "회사 대표 계정만 직원 권한을 바꿀 수 있습니다") });
    const { result } = await renderAndSelect();
    await waitFor(() => expect(result.current.customPermissions).toEqual({ canViewSales: true }));

    await act(async () => { await result.current.handleSavePermissions(); });

    expect(toast.error).toHaveBeenCalledWith("저장 실패: 회사 대표 계정만 직원 권한을 바꿀 수 있습니다");
    expect(apiFetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/api/v2/r/employees/emp-1"), expect.anything());
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.selectedPermissionsUser).not.toBeNull();
  });

  it("member_id 가 없는 직원은 서버 권한 API 를 부르지 않는다", async () => {
    mockV2({ row: { ...ROW, member_id: null } });
    const { result } = await renderAndSelect();
    expect(result.current.customPermissions).toEqual({});

    await act(async () => { await result.current.handleSavePermissions(); });

    const memberCalls = vi.mocked(v2Fetch).mock.calls.filter(([url]) => String(url).includes("/api/v2/members/"));
    expect(memberCalls).toHaveLength(0);
    expect(apiFetchMock).toHaveBeenCalledWith("/api/v2/r/employees/emp-1", expect.objectContaining({ method: "PATCH" }));
  });

  it("권한 읽기가 2단계 인증 요구로 막히면 토스트를 띄우지 않는다", async () => {
    mockV2({ getErr: new V2Error(403, "MFA_REQUIRED", "x") });
    await renderAndSelect();
    await waitFor(() => {
      expect(v2Fetch).toHaveBeenCalledWith(`/api/v2/members/${MID}/permissions`, expect.anything());
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("대표가 아니면 권한 읽기에서 대표 전용 문구를 보인다", async () => {
    mockV2({ getErr: new V2Error(403, "OWNER_REQUIRED", "회사 대표 계정만 직원 권한을 바꿀 수 있습니다") });
    await renderAndSelect();
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("직원 권한은 회사 대표 계정만 보고 바꿀 수 있습니다");
    });
  });

  it("서버 권한을 다 읽기 전에는 저장을 막고 PUT 을 보내지 않는다", async () => {
    let release: (v: unknown) => void = () => {};
    vi.mocked(v2Fetch).mockImplementation(async (url: string, init?: { method?: string }) => {
      if (url.startsWith("/api/v2/r/employees")) return { rows: [ROW] } as never;
      if (url.startsWith("/api/v2/members/") && !init?.method) {
        return new Promise((r) => { release = r; }) as never;
      }
      return {} as never;
    });
    const { result } = await renderAndSelect();
    await waitFor(() => expect(result.current.permissionsLoadState).toBe("loading"));

    await act(async () => { await result.current.handleSavePermissions(); });

    const puts = vi.mocked(v2Fetch).mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === "PUT");
    expect(puts).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith("현재 권한을 다 불러온 뒤에 저장할 수 있습니다");
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.selectedPermissionsUser).not.toBeNull();

    await act(async () => { release({ permissions: { canViewSales: true } }); });
    await waitFor(() => expect(result.current.permissionsLoadState).toBe("ready"));
    expect(result.current.customPermissions).toEqual({ canViewSales: true });
  });

  it("서버 권한 읽기가 실패하면 저장을 막는다", async () => {
    mockV2({ getErr: new V2Error(500, "INTERNAL", "x") });
    const { result } = await renderAndSelect();
    await waitFor(() => expect(result.current.permissionsLoadState).toBe("error"));

    await act(async () => { await result.current.handleSavePermissions(); });

    const puts = vi.mocked(v2Fetch).mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === "PUT");
    expect(puts).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith("현재 권한을 다 불러온 뒤에 저장할 수 있습니다");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("member_id 가 없는 직원은 읽기 상태가 ready 라 옛 경로 저장이 막히지 않는다", async () => {
    mockV2({ row: { ...ROW, member_id: null } });
    const { result } = await renderAndSelect();
    expect(result.current.permissionsLoadState).toBe("ready");
  });

  it("저장 버튼은 읽는 중·실패에는 잠기고 다 읽으면 열린다", () => {
    const props = {
      selectedPermissionsUser: { ...ROW, uid: "u-1", rank: "사원" } as never,
      setSelectedPermissionsUser: vi.fn(), customPermissions: {}, setCustomPermissions: vi.fn(),
      permTab: "modules" as const, setPermTab: vi.fn(), isUpdatingPermissions: false, handleSavePermissions: vi.fn(),
    };
    const { rerender } = render(<StaffEditModal {...props} permissionsLoadState="loading" />);
    expect((screen.getByRole("button", { name: "권한 불러오는 중..." }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<StaffEditModal {...props} permissionsLoadState="error" />);
    expect((screen.getByRole("button", { name: "권한 불러오기 실패" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<StaffEditModal {...props} permissionsLoadState="ready" />);
    expect((screen.getByRole("button", { name: "설정 저장" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
