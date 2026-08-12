# 권한 시스템 정합성 수정 — Batch 2 (UI)

Batch 1(백엔드/로직: 부서범위 연동, 전사조회 통일, work_type 직급고정, WORM로그)은 이미 커밋됨. 이번 배치는 UI입니다.

## Context — 조사로 확인된 중요 사실

- **`src/components/hr/StaffCardModal.tsx`는 죽은 코드입니다.** `StaffManagement.tsx:6`에서 import만 되고 실제로는 어디서도 렌더링되지 않습니다. 실제로 화면에 쓰이는 개인별 권한 편집 모달은 **`src/components/staff/StaffEditModal.tsx`**이고, `StaffManagement.tsx:220-229`에서 렌더링됩니다.
- `StaffEditModal.tsx`는 지금 `canViewDashboard`, `canViewScm`, `canViewHr` 등 **메뉴 조회(View) 권한**과 `allowedBranches`(지점 열람범위)만 다룹니다. `WRITE_PERMISSION_KEYS`(`canWriteFinance`, `canWriteSales`, `canWriteProduction`, `canManageWarehouse`, `canApproveOrders` — `src/utils/permissions.ts`에 정의)는 이 모달에 전혀 노출되어 있지 않습니다. 이게 원래 사장님이 지적한 "커스텀권한과 직급권한이 연동 안 됨" 문제의 실제 원인입니다 — 개인별로 쓰기권한을 조정할 UI 자체가 없었던 것입니다.
- `PermTab` 타입(`src/hooks/useStaffManagement.ts:37`)은 `"basic" | "orders" | "erp" | "alerts"`로 정의되어 있는데, 이건 죽은 `StaffCardModal.tsx`의 탭 이름입니다. 실제 `StaffEditModal.tsx`는 `"modules" | "branches"`를 쓰면서 `as unknown as PermTab`으로 타입을 강제 우회하고 있습니다.
- `RankPermissionMatrix.tsx`는 props 없는 컴포넌트(`export default function RankPermissionMatrix()`)이고, 외곽 wrapper는 `<div className="border ... rounded-xl overflow-hidden">`이며 그 안에 header div(약 116-141줄) → grid/table(약 150줄~) → footer div(약 228줄~) 순서로 구성. `StaffManagement.tsx`에서는 그냥 `<div className="pt-2">`로만 감싸고 있어 접기/펼치기 기능이 없습니다.
- `StaffManagement.tsx` 186-217줄: `RankPermissionMatrix`(186-189) → `DepartmentManagementSection`(191-199) → `StaffTable`(201-216) 순서로 형제 요소로 나열되어 있습니다.
- 재사용 가능한 공용 Accordion/Tabs 컴포넌트는 이 코드베이스에 없습니다 — 각 컴포넌트가 자체 `useState`로 접기/펼치기를 직접 구현하는 관례입니다. 새로 만들 때도 이 관례를 따르세요(외부 라이브러리 추가 금지).
- `handleSavePermissions`(`useStaffManagement.ts:298-314`)는 `callApi("/api/hr/staff", { targetUid, updates: { custom_permissions: customPermissions } })`로 저장합니다 — 이 저장 경로는 그대로 재사용하면 됩니다(Batch 1에서 이미 이 라우트에 WORM 로그도 붙어 있음).
- `GET /api/settings/rank-permissions`가 이미 존재합니다(`route.ts:26`) — 회사의 `rankPermissionMatrix`를 조회하는 용도로 그대로 재사용하세요.

## 목표

### 1. 죽은 코드 정리
- `src/components/hr/StaffCardModal.tsx` 파일을 삭제하세요.
- `StaffManagement.tsx`에서 해당 import 구문을 제거하세요.

### 2. `PermTab` 타입 정리 및 쓰기권한 탭 추가 — `StaffEditModal.tsx` + `useStaffManagement.ts`
- `PermTab` 타입(`useStaffManagement.ts:37`)을 실제 사용되는 값으로 다시 정의하세요: `"modules" | "branches" | "write"`. `StaffEditModal.tsx`의 `as unknown as PermTab` 캐스팅을 제거하고 정상적으로 타입이 맞도록 고치세요.
- `StaffEditModal.tsx`에 3번째 탭 **"쓰기 권한"**(`write`)을 추가하세요. 이 탭에서는 `WRITE_PERMISSION_KEYS`(재무/영업/생산/창고관리/발주승인, 라벨은 `RankPermissionMatrix.tsx`가 쓰는 한글 라벨과 통일)의 각 모듈마다 **3단 선택 컨트롤**(세그먼트 버튼 3개: "직급 기준" / "허용" / "차단")을 렌더링하세요.
  - `customPermissions[key] === true` → "허용" 선택됨
  - `customPermissions[key] === false` → "차단" 선택됨
  - `customPermissions[key] === undefined` → "직급 기준" 선택됨 (이 상태에서 저장 시 해당 키를 `customPermissions` 객체에서 제거해서 undefined로 유지 — `false`를 넣으면 안 됩니다)
  - 각 모듈 옆에 참고용으로 "(직급 기준값: 허용/차단)" 텍스트를 작게 표시하세요 — 대상 직원(`selectedPermissionsUser.rank`)의 현재 직급이 매트릭스에서 실제로 어떤 값을 갖는지 보여주는 것입니다.
- 이 매트릭스 기준값을 보여주려면 대상 직원의 rank와 회사의 rankPermissionMatrix가 필요합니다. `StaffEditModal`이 열릴 때(즉 `selectedPermissionsUser`가 설정될 때) `GET /api/settings/rank-permissions`를 호출해서 매트릭스를 가져오세요(모달 내부에서 `useEffect`로 처리하거나 `useStaffManagement.ts`에 상태를 추가해도 됩니다 — 판단해서 구현하세요).

### 3. RankPermissionMatrix 아코디언(접기/펼치기) — `RankPermissionMatrix.tsx`
- 컴포넌트 내부에 `const [isCollapsed, setIsCollapsed] = useState(true)` 추가(기본값: 접힌 상태).
- header div(약 116-141줄)에 접기/펼치기 토글 버튼을 추가하세요(예: 우측에 chevron 아이콘, 클릭 시 `isCollapsed` 토글).
- grid/table 부분과 footer(저장 버튼 포함) 부분을 `{!isCollapsed && (...)}）`로 감싸서 접혔을 때 숨기세요.

### 4. 3개 권한 패널을 "권한 관리" 섹션 안에 탭으로 통합 — `StaffManagement.tsx`
- 186-199줄의 `RankPermissionMatrix`와 `DepartmentManagementSection`을 감싸는 새 wrapper를 만드세요: 상위에 "권한 관리"라는 제목의 카드, 그 안에 탭 2개("직급별 권한" / "부서별 권한")를 로컬 `useState`로 구현하고, 선택된 탭에 따라 `RankPermissionMatrix` 또는 `DepartmentManagementSection` 중 하나만 렌더링하세요. (이 두 컴포넌트는 이미 각자 완결된 컴포넌트이므로 내부 로직은 건드리지 말고 바깥 탭 껍데기만 씌우세요.)
- `StaffTable`(201-216줄)은 그대로 별도 섹션으로 유지하세요 — 이건 직원 목록이라 "권한 설정 패널"이 아니라 개별 직원 액션(개인권한 편집, 실효권한 보기)의 진입점입니다.

### 5. 실효 권한 미리보기
- **서버**: `src/utils/permissions.ts`에 새 함수를 추가하세요:
  ```typescript
  export async function getEffectivePermissionBreakdown(
    uid: string, company_code: string, moduleKey: keyof UserPermissions, adminDb: FirebaseFirestore.Firestore
  ): Promise<{ allowed: boolean; source: 'individual' | 'department_block' | 'rank_matrix' | 'legacy_threshold' | 'master' | 'tenant_mismatch' }>
  ```
  `checkWritePermission()`과 정확히 같은 판정 순서(테넌트격리 → master/admin → custom_permissions → 부서범위 → 매트릭스 → 레거시폴백)를 따르되, 각 단계에서 어떤 근거로 최종 판정이 났는지 `source`로 같이 반환하세요. **로직을 두 곳에 중복 작성하지 말고**, `checkWritePermission()`이 이 함수를 내부적으로 호출해서 `.allowed`만 반환하도록 리팩터링하세요(기존 `checkWritePermission` 호출부는 코드 변경 없이 그대로 동작해야 합니다).
- 새 API 라우트 `src/app/api/hr/staff/effective-permissions/route.ts` (GET, `?targetUid=...`): 인증 확인 후(`verifyUser` 사용), 대상 직원이 같은 회사 소속인지 확인하고, `WRITE_PERMISSION_KEYS` 5개 전부에 대해 `getEffectivePermissionBreakdown()`을 호출해서 `{ moduleKey, allowed, source }[]` 배열을 반환하세요.
- **클라이언트**: `StaffTable.tsx`의 각 직원 행에 작은 버튼("실효 권한 보기")을 추가하세요. 클릭 시 새 모달 `src/components/staff/EffectivePermissionModal.tsx`를 열어서 위 API를 호출하고, 5개 모듈 × {허용여부, 근거(한글로: "개인 설정" / "부서 미허용으로 차단" / "직급 매트릭스" / "레거시 기본값" / "최고관리자")} 표를 보여주세요.

## 하지 말 것
- `checkWritePermission()`의 판정 결과(어떤 입력에 대해 true/false를 리턴하는지)는 Batch 1에서 이미 검증됐으니 절대 바뀌면 안 됩니다 — `getEffectivePermissionBreakdown()`은 그 판정 로직을 그대로 재사용/위임하는 것이지 새로 판단 기준을 만드는 게 아닙니다.
- `RankPermissionMatrix.tsx`, `DepartmentManagementSection.tsx`의 내부 로직(매트릭스 저장, 부서 CRUD)은 건드리지 마세요 — 이번엔 바깥 껍데기(아코디언, 탭)만 추가합니다.
- MBO 페이지는 이번에도 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. `StaffCardModal.tsx` 삭제 및 import 제거 확인.
4. `PermTab` 타입 캐스팅 우회(`as unknown as`)가 사라졌는지 확인.
5. 쓰기권한 3단 선택이 실제로 `custom_permissions`에 true/false/필드삭제로 정확히 매핑되는지 확인.
6. `checkWritePermission()`과 `getEffectivePermissionBreakdown()`이 로직 중복 없이 일관되게 동작하는지 확인.
7. 결과 보고: 변경/신규/삭제된 파일 목록과 각각 무엇이 바뀌었는지 요약.
