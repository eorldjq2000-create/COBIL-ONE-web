# Batch 3 — 모달 clipping/성능 버그 수정 + 지점열람권한 실기능화

## Context
사장님이 방금 배포된 "실효 권한 미리보기" 모달을 열었더니 (1) 화면 전체가 아니라 표 영역 근처에서만 좁게 잘려 보이고 (2) 로딩이 너무 오래 걸린다고 지적. 조사 결과 원인 2가지 확인:

1. **모달 clipping**: `EffectivePermissionModal`이 `StaffTable.tsx:47`의 `overflow-hidden` 래퍼 안에 중첩 렌더링되고 있고, 상위 `SnapScrollContainer.tsx:203`가 `WebkitOverflowScrolling: "touch"`(iOS 전용 스크롤 최적화 속성)를 인라인으로 걸고 있어 `position: fixed` 자식이 진짜 뷰포트가 아니라 이 스크롤 컨테이너 안에 갇히는 WebKit 특유의 버그가 겹쳤음. 같은 `SnapScrollContainer` 아래 있는 다른 모달들(`StaffEditModal`, `BranchManagementModal`, `TransferRequestModal` — 전부 `StaffManagement.tsx`에서 렌더링)도 이론상 같은 위험이 있음.
2. **로딩 지연**: `getEffectivePermissionBreakdown()`(`src/utils/permissions.ts`)이 모듈 1개당 Users문서/Companies문서/Departments문서를 매번 새로 조회함. `src/app/api/hr/staff/effective-permissions/route.ts`가 이 함수를 `WRITE_PERMISSION_KEYS` 5개에 대해 `Promise.all`로 각각 호출하고 있어서, 모달 하나 열 때마다 같은 데이터를 5번 중복 조회하게 됨(최대 15~25회 Firestore 왕복).

추가로 사장님이 별도로 지적한 문제: `StaffEditModal.tsx`의 "지점 열람 권한" 탭이 완전히 가짜 기능이었음 — 지점 목록이 `['본사', '강남지점', '판교지점', '부산지점']`로 하드코딩돼 있고(실제 회사별 지점을 반영 안 함), 체크박스로 저장하는 `custom_permissions.allowedBranches` 필드는 코드베이스 어디에서도 읽히지 않아 실제 권한에 전혀 영향을 못 줌. **사장님이 "실제로 연동까지 구현"을 선택** — 이번 배치에서 진짜 기능으로 만듭니다.

## 목표

### 1. 모달 clipping 수정 — React Portal 적용
4개 모달을 전부 `ReactDOM.createPortal(..., document.body)`로 감싸서 어떤 부모의 overflow/스크롤 컨테이너에도 영향받지 않고 항상 진짜 뷰포트 기준으로 렌더링되게 하세요:
- `src/components/staff/EffectivePermissionModal.tsx`
- `src/components/staff/StaffEditModal.tsx`
- `src/components/hr/BranchManagementModal.tsx`
- `src/components/hr/TransferRequestModal.tsx`

각 파일 상단에 `import { createPortal } from "react-dom"` 추가하고, 기존 `return (<div className="fixed inset-0...">...)` 구조를 `return createPortal(<div className="fixed inset-0...">...</div>, document.body)`로 바꾸세요. 로직/스타일/props는 그대로 유지하고 렌더링 방식만 바꾸는 겁니다. (`document.body`가 SSR에서 없을 수 있으니 컴포넌트가 이미 `if (!user) return null` 류의 조건부 렌더링을 하고 있는지 확인하고, 클라이언트에서만 렌더되는 걸 보장하세요 — 이미 `"use client"`인 파일들이니 문제없을 겁니다.)

### 2. Firestore 중복조회 제거 — `src/utils/permissions.ts`
`getEffectivePermissionBreakdown()`이 매 호출마다 Users/Companies/Departments를 새로 읽는 구조를 리팩터링하세요:
- 내부 로직을 "컨텍스트 조회"(Users 1회, Companies 1회, 필요시 Departments 1회)와 "순수 판정"(DB 접근 없이 컨텍스트만으로 allowed+source 계산) 두 단계로 분리하세요.
- 기존 `checkWritePermission(uid, company_code, moduleKey, adminDb)`와 `getEffectivePermissionBreakdown(uid, company_code, moduleKey, adminDb)` 시그니처는 **그대로 유지**하세요(내부적으로 컨텍스트 조회 후 순수판정 1회 호출하는 식으로만 구현) — 이미 검증된 다른 API 라우트들이 이 시그니처로 호출 중이라 깨지면 안 됩니다.
- 새 함수를 추가하세요: `getEffectivePermissionBreakdownBatch(uid: string, company_code: string, moduleKeys: (keyof UserPermissions)[], adminDb): Promise<{moduleKey, allowed, source}[]>` — 컨텍스트 조회를 **한 번만** 하고, `moduleKeys` 배열을 순회하며 순수판정 함수를 반복 호출해서 결과 배열을 반환하세요.
- `src/app/api/hr/staff/effective-permissions/route.ts`가 `Promise.all(moduleKeys.map(...))` 대신 이 새 배치 함수를 한 번 호출하도록 바꾸세요.

### 3. StaffEditModal "지점 열람 권한" 탭 — 실제 데이터로 교체
- `StaffEditModal.tsx`의 props에 `companyBranches: string[]`을 추가하고, `StaffManagement.tsx:245`의 `<StaffEditModal .../>` 호출에 `companyBranches={companyBranches}`를 추가하세요(이미 그 컴포넌트 스코프에 `companyBranches` 변수가 있습니다 — 다른 형제 모달들도 이미 이렇게 받고 있음, 260/272번 줄 참고).
- 하드코딩된 `['본사', '강남지점', '판교지점', '부산지점']` 배열을 props로 받은 `companyBranches`로 교체하세요.

### 4. `allowedBranches`를 실제 지점 조회범위 필터에 연동
`src/utils/permissions.ts`에 새 헬퍼를 추가하세요:
```typescript
export function getViewableBranchSet(
  rank: RankType | undefined, role: string | undefined,
  myBranch: string | undefined, allowedBranches?: string[] | null
): 'ALL' | Set<string> {
  if (isCompanyWideScope(rank, role)) return 'ALL';
  const set = new Set<string>();
  if (myBranch) set.add(myBranch);
  if (Array.isArray(allowedBranches)) allowedBranches.forEach(b => set.add(b));
  return set;
}
```

다음 8개 파일의 지점 필터링 로직을 이 헬퍼를 쓰도록 바꾸세요 — **이사 이상/master가 `currentViewBranchId`로 특정 지점을 골라보는 기존 동작(단일 지점 선택 UI)은 절대 건드리지 마세요.** 바뀌는 건 "이사 미만 + master 아님"인 사용자가 자기 지점 하나만 보던 걸 `getViewableBranchSet()`이 반환하는 Set(본인 지점 + custom_permissions.allowedBranches)으로 보게 되는 부분입니다.

예시 (`useWarehouseTransactions.ts:67-75`, 참고용 — 실제 각 파일 구조가 조금씩 다르니 그 파일의 기존 로직을 읽고 동일한 취지로 고치세요):
```typescript
// 기존
const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
if (!isMaster || !isHQView) {
  const filterBranch = isMaster ? currentViewBranchId : (appUser?.branch || "공통");
  fetchedLists = fetchedLists.filter(list => list.branch_id === "공통" || list.branch_id === filterBranch);
}

// 변경 후
const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
if (!isMaster || !isHQView) {
  if (isMaster) {
    // 이사 이상/master가 특정 지점을 골라본 경우 — 기존 그대로
    fetchedLists = fetchedLists.filter(list => list.branch_id === "공통" || list.branch_id === currentViewBranchId);
  } else {
    const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
    fetchedLists = fetchedLists.filter(list => list.branch_id === "공통" || (viewable !== 'ALL' && viewable.has(list.branch_id)));
  }
}
```

대상 파일 8개:
1. `src/hooks/useWarehouseTransactions.ts`
2. `src/hooks/useSalesDashboard.ts` (Batch 1에서 손댄 두 지점 다)
3. `src/hooks/useProduction.ts` (두 지점 다)
4. `src/hooks/useMydbDashboard.ts`
5. `src/hooks/useClientsContent.ts` (두 지점 다)
6. `src/hooks/useBranchTransfer.ts`
7. `src/hooks/sidebar/useSidebarWarehouse.ts`
8. `src/hooks/useHrDashboard.ts` — 이 파일은 `effectiveBranchFilter = isDirectorOrAbove ? branchFilter : myBranch` 처럼 단일 지점 문자열을 그대로 Firestore 쿼리 `where("branch", "==", ...)`에 쓰고 있을 수 있습니다. 이 경우 `Set` 자체를 넘길 수 없으니, `viewable === 'ALL'`이면 쿼리에서 branch 필터를 아예 빼고, 아니면 Firestore `where("branch", "in", Array.from(viewable))`로 바꾸세요(Firestore `in`은 최대 10개 제한 — 이 프로젝트 규모에서 지점 10개 넘는 경우는 없다고 가정해도 되지만, 혹시 있으면 청크 분할하세요, `checkWritePermission`의 부서 조회에서 이미 쓴 청크 패턴 참고).

## 하지 말 것
- `isCompanyWideScope()`, `checkWritePermission()`, `getEffectivePermissionBreakdown()`의 기존 판정 결과(누가 true/false를 받는지)는 바뀌면 안 됩니다 — 이건 이미 검증된 로직입니다. 이번엔 지점 "조회 범위"라는 별개의 축을 확장하는 것뿐입니다.
- 이사 이상/master가 `currentViewBranchId`로 지점을 선택해서 보는 기존 UX는 절대 건드리지 마세요.
- MBO 페이지는 이번에도 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. 4개 모달 전부 `createPortal` 적용됐는지 확인.
4. `getEffectivePermissionBreakdownBatch`가 컨텍스트를 정말 한 번만 조회하는지(Users 1회, Companies 1회) 코드로 확인.
5. `allowedBranches`가 실제로 8개 파일의 지점필터에 반영되는지, 마스터/이사이상의 기존 지점선택 UX가 그대로인지 diff로 확인.
6. 결과 보고: 변경된 파일 목록과 각각 무엇이 바뀌었는지 요약.
