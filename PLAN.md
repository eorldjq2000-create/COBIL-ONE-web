---
intent: "PGR112-PERMLOAD: 직원 권한 편집 모달은 서버 권한(GET /api/v2/members/:id/permissions)을 읽기 전에도 옛 custom_permissions 를 보여 주고 저장 버튼이 열려 있다. 서버 PUT 은 전체 교체라 다 읽기 전·읽기 실패 뒤에 저장하면 낡은 값으로 서버 권한을 덮어 회수까지 일어난다(PGR107 후속). 읽기 상태를 내보내고, ready 가 아니면 훅과 버튼 두 곳에서 저장을 막는다"
risk: medium
base: a5dd5fba
bundle: "PGR107 화면 연결의 후속 경합 한 건 — 진행 중인 다른 화면 계약 없음"
owns:
  - src/hooks/staff-management/memberPermissionsApi.ts
  - src/hooks/useStaffManagement.ts
  - src/components/StaffManagement.tsx
  - src/components/staff/StaffEditModal.tsx
  - src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx
  - src/hooks/staff-management/memberPermissionsApi.test.ts
  - src/components/staff/__tests__/staffManagement.ui.test.tsx
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all a5dd5fba). useMemberPermissionsLoader 는 src/hooks/staff-management/memberPermissionsApi.ts:71~104 에 있고 호출부는 src/hooks/useStaffManagement.ts:24 하나(git grep). 저장은 useStaffManagement.ts:115 handleSavePermissions, member_id 가 있으면 :119 saveMemberPermissions(PUT). 저장 버튼은 src/components/staff/StaffEditModal.tsx:141~146, 모달 props 는 src/components/StaffManagement.tsx:156~166 에서 넘긴다. 저장 버튼 문구를 단언하는 다른 시험은 없다(git grep 설정 저장). memberPermissionsApi.test.ts 는 순수 함수 시험이라 바뀌지 않는다. staffManagement.ui.test.tsx 는 StaffManagement 를 그리므로 회귀 확인용으로 owns 에 넣었다(바꾸지 않는다)"
tests_checked:
  - "staffPermissionsV2.ui.test.tsx 기존 6건(H1~H6)은 그대로 두고 4건을 더한다. staffManagement.ui.test.tsx·memberPermissionsApi.test.ts 는 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/staff-management && npx vitest run -c vitest.ui.config.mts src/components/staff && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR112-PERMLOAD — 서버 권한을 다 읽기 전에는 저장 막기

이 계약의 커밋 명령: `git commit -m "PGR112-PERMLOAD: 직원 권한 모달은 서버 권한을 다 읽기 전·읽기 실패 시 저장을 막음(전체 교체 PUT 경합)"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저 — src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx

1-1. 1번 줄 `import { act, renderHook, waitFor } from "@testing-library/react";` 를 아래로 바꾼다.
```tsx
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
```

1-2. `vi.mock("@/lib/audit/accessBeacon", () => ({ logPiiView: vi.fn() }));` 줄 바로 다음 줄에 넣는다.
```tsx
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (k: string) => k }) }));
```

1-3. `import { useStaffManagement } from "@/hooks/useStaffManagement";` 줄 바로 다음 줄에 넣는다.
```tsx
import { StaffEditModal } from "@/components/staff/StaffEditModal";
```

1-4. 마지막 시험 `it("대표가 아니면 권한 읽기에서 대표 전용 문구를 보인다", ...)` 를 닫는 `  });` 줄 바로 다음, 파일 끝 `});`(describe 닫기) 위에 빈 줄 하나와 아래 4건을 넣는다.
```tsx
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

    await act(async () => {
      await result.current.handleSavePermissions();
    });

    const puts = vi.mocked(v2Fetch).mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method === "PUT");
    expect(puts).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith("현재 권한을 다 불러온 뒤에 저장할 수 있습니다");
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.selectedPermissionsUser).not.toBeNull();

    await act(async () => {
      release({ permissions: { canViewSales: true } });
    });
    await waitFor(() => expect(result.current.permissionsLoadState).toBe("ready"));
    expect(result.current.customPermissions).toEqual({ canViewSales: true });
  });

  it("서버 권한 읽기가 실패하면 저장을 막는다", async () => {
    mockV2({ getErr: new V2Error(500, "INTERNAL", "x") });
    const { result } = await renderAndSelect();
    await waitFor(() => expect(result.current.permissionsLoadState).toBe("error"));

    await act(async () => {
      await result.current.handleSavePermissions();
    });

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
      setSelectedPermissionsUser: vi.fn(),
      customPermissions: {},
      setCustomPermissions: vi.fn(),
      permTab: "modules" as const,
      setPermTab: vi.fn(),
      isUpdatingPermissions: false,
      handleSavePermissions: vi.fn(),
    };
    const { rerender } = render(<StaffEditModal {...props} permissionsLoadState="loading" />);
    expect((screen.getByRole("button", { name: "권한 불러오는 중..." }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<StaffEditModal {...props} permissionsLoadState="error" />);
    expect((screen.getByRole("button", { name: "권한 불러오기 실패" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<StaffEditModal {...props} permissionsLoadState="ready" />);
    expect((screen.getByRole("button", { name: "설정 저장" }) as HTMLButtonElement).disabled).toBe(false);
  });
```

### §2 src/hooks/staff-management/memberPermissionsApi.ts

2-1. 1번 줄 `import { useEffect } from "react";` 를 `import { useEffect, useState } from "react";` 로 바꾼다.

2-2. 71번 줄 `export function useMemberPermissionsLoader(` 를 아래로 바꾼다.
```ts
// 서버 권한 읽기 상태 — ready 가 아니면 저장을 막는다(PUT 은 전체 교체라 다 읽기 전 저장하면 낡은 권한으로 덮인다, PGR107 후속)
export type PermissionsLoadState = "ready" | "loading" | "error";

export function useMemberPermissionsLoader(
```

2-3. 74~79번 줄
```ts
  setPerms: Dispatch<SetStateAction<UserPermissions>>,
) {
  useEffect(() => {
    setPerms({ ...(user?.custom_permissions ?? {}) });
    if (!user?.member_id) return;
    const controller = new AbortController();
```
을 아래로 바꾼다.
```ts
  setPerms: Dispatch<SetStateAction<UserPermissions>>,
): PermissionsLoadState {
  const [loadState, setLoadState] = useState<PermissionsLoadState>("ready");
  useEffect(() => {
    setPerms({ ...(user?.custom_permissions ?? {}) });
    if (!user?.member_id) {
      setLoadState("ready");
      return;
    }
    setLoadState("loading");
    const controller = new AbortController();
```

2-4. `        setPerms(toMemberPermissionPayload(data?.permissions) as UserPermissions);` 줄 바로 다음 줄에 `        setLoadState("ready");` 를 넣는다.

2-5. catch 안의 `        const code = e instanceof V2Error ? e.code : "";` 줄 바로 위에 `        setLoadState("error");` 를 넣는다(그 위 `if (controller.signal.aborted) return;` 줄 다음 — 중단된 요청은 상태를 바꾸지 않는다).

2-6. 함수 끝 `  }, [user, companyId, setPerms]);` 줄 바로 다음(닫는 `}` 위)에 `  return loadState;` 를 넣는다.

### §3 src/hooks/useStaffManagement.ts

3-1. 24번 줄 `  useMemberPermissionsLoader(selectedPermissionsUser, ...` 의 맨 앞 `  useMemberPermissionsLoader(` 를 `  const permissionsLoadState = useMemberPermissionsLoader(` 로 바꾼다(나머지 인수는 그대로).

3-2. handleSavePermissions 안 `    if (!selectedPermissionsUser || !appUser?.company_code) return;` 줄 바로 다음에 넣는다.
```ts
    if (selectedPermissionsUser.member_id && permissionsLoadState !== "ready") {
      toast.error("현재 권한을 다 불러온 뒤에 저장할 수 있습니다");
      return;
    }
```

3-3. return 객체의 `    isUpdatingPermissions,`(142번 줄) 바로 다음 줄에 `    permissionsLoadState,` 를 넣는다.

### §4 src/components/StaffManagement.tsx

4-1. 30번 줄 `    isUpdatingPermissions,` 바로 다음 줄에 `    permissionsLoadState,` 를 넣는다.

4-2. 164번 줄 `        isUpdatingPermissions={isUpdatingPermissions}` 바로 다음 줄에 `        permissionsLoadState={permissionsLoadState}` 를 넣는다.

### §5 src/components/staff/StaffEditModal.tsx

5-1. 10번 줄 `import { JoinDateField } from "./JoinDateField"` 바로 다음 줄에 넣는다.
```tsx
import type { PermissionsLoadState } from "@/hooks/staff-management/memberPermissionsApi"
```

5-2. props 인터페이스 19번 줄 `  isUpdatingPermissions: boolean` 바로 다음 줄에 `  permissionsLoadState?: PermissionsLoadState` 를 넣는다.

5-3. 함수 인수 37번 줄 `  isUpdatingPermissions,` 바로 다음 줄에 `  permissionsLoadState = "ready",` 를 넣는다.

5-4. 저장 버튼의 `            disabled={isUpdatingPermissions}`(파일에 하나뿐)를 `            disabled={isUpdatingPermissions || permissionsLoadState !== "ready"}` 로 바꾼다.

5-5. `            {isUpdatingPermissions ? "저장 중..." : "설정 저장"}` 를 아래로 바꾼다.
```tsx
            {isUpdatingPermissions
              ? "저장 중..."
              : permissionsLoadState === "loading"
                ? "권한 불러오는 중..."
                : permissionsLoadState === "error"
                  ? "권한 불러오기 실패"
                  : "설정 저장"}
```

### §6 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add src/hooks/staff-management/memberPermissionsApi.ts src/hooks/useStaffManagement.ts src/components/StaffManagement.tsx src/components/staff/StaffEditModal.tsx src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 verify 출력 마지막 20줄과 staffPermissionsV2.ui.test.tsx 시험 수(6→10)를 적는다.

## 허용
- REPORT.md 작성.
- 위 §1~§5 의 바꿈과 삽입만.

## 금지
- 기존 시험·단언 삭제·완화 금지(staffPermissionsV2.ui.test.tsx 의 기존 6건, 특히 MFA_REQUIRED 시험의 `expect(toast.error).not.toHaveBeenCalled()` 와 OWNER_REQUIRED 문구 단언). 기대값 변경·skip 금지.
- MFA_REQUIRED·OWNER_REQUIRED 의 기존 토스트 동작(memberPermissionsApi.ts:91~95)을 바꾸지 마라 — 상태만 error 로 둔다.
- member_id 가 없는 직원의 옛 저장 경로(saveLegacyCustomPermissions, useStaffManagement.ts:120)를 막지 마라.
- 저장 버튼을 숨기거나 지우지 마라 — 잠그고 문구만 바꾼다.
- 서버 라우트·DB 마이그레이션·owns 밖 파일 수정 금지. --no-verify 금지.
