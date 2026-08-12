# 직급별 세부 권한 매트릭스 신설 + 기존 권한 시스템 통합/버그수정

## Context
"임직원 권한" 화면에 회사별·직급별·모듈별로 쓰기 권한을 세밀하게 조정할 수 있는 매트릭스를 새로 만듭니다. 조사 결과 지금 이 회사 하나에 권한 관련 저장 위치가 **4곳**이나 흩어져 있고, 그중 3곳이 버그이거나 완전히 죽어있는 장식품 설정이었습니다:

1. `Companies/{cc}.rbac_permissions` (`MasterSecurityControlCard.tsx` + `/api/settings/rbac`) — **완전히 죽은 설정**. 저장은 되지만 이 컴포넌트 자기 자신 말고 어디서도 안 읽힘. 실제로 아무것도 안 막음.
2. `Companies/{cc}.permissionSettings.defaultWriteRankLevel` — 유일하게 일부 작동하는 필드(재무 예산(budget) API 하나만 이걸 읽음).
3. `Companies/{cc}.default_staff_permissions` (`PermissionPolicySection.tsx` + `/api/settings/permissions`) — **저장 버그**. UI가 읽는 필드(2번)와 저장 API가 쓰는 필드(이 필드)가 달라서, "저장하기"를 눌러도 실제로는 아무 효과가 없음.
4. `Users.{uid}.custom_permissions` — 직원 개별 오버라이드. 이것만 정상 작동(명시적 true/false가 항상 우선).

그리고 `permission_level` 필드 자체도 스케일이 안 맞습니다: 신규가입(`register-staff`)은 1~8 스케일로 넣는데, 지점장이 직급을 배정(`staff-update`)하면 `RankWeight`(10~100) 스케일로 덮어씁니다. `permissionLevel >= 7` 같은 비교가 전체 19개 파일에 있는데 전부 1~8을 가정하고 있어서, 승인된 직원은 RankWeight 값(10~100) 때문에 거의 모든 권한체크를 그냥 통과해버리는 보안 버그입니다.

## 최종 결정된 설계

### 1. 신규 매트릭스 데이터 모델
- 저장 위치: `Companies/{companyCode}.rankPermissionMatrix` — 형태: `{ [rank: string]: { [moduleKey: string]: boolean } }`
- `rank`는 `RankType`(`src/constants/rankWeight.ts`)의 10개 문자열 그대로 키로 사용(숫자 변환 없음): 사원/주임/대리/과장/차장/팀장/부장/지점장/이사/대표
- `moduleKey`는 기존 `WRITE_PERMISSION_KEYS`(`src/utils/permissions.ts`) 5개 그대로: `canWriteFinance`, `canWriteSales`, `canWriteProduction`, `canManageWarehouse`, `canApproveOrders`
- 즉 회사당 10×5 = 50칸짜리 boolean 그리드.

### 2. `permission_level` 스케일 통일
- `RankWeight`(10~100) 스케일로 전체 통일합니다. `src/app/api/auth/register-staff/route.ts`의 `permission_level: 1`을 `permission_level: 10`(사원 기본값)으로 수정.
- `src/app/api/companies/staff-update/route.ts:110`은 이미 `RankWeight[rank]`를 쓰고 있으므로 그대로 둠(이쪽이 맞는 스케일이었음, 잘못된 건 register-staff 쪽).
- 1~8 스케일을 가정하고 비교하던 기존 코드 전부 RankWeight 스케일 기준으로 재보정하세요. 특히:
  - `src/utils/permissions.ts` `hasPermission()`의 기본 파라미터 `companyDefaultWriteRank: number = 4` → 새 매트릭스 체계에서는 이 숫자비교 자체가 필요 없어지므로(아래 4번 참고) 이 함수 자체를 매트릭스 룩업 방식으로 다시 작성.
  - `src/app/api/hr/staff/route.ts:39-40`의 `permissionLevel >= 7` — RankWeight 스케일 기준으로 재계산(몇 등급 이상이어야 하는지는 기존 의도를 보존해서 적절히 환산 — 예: 기존에 8단계 중 7단계였다면 RankWeight에서 그에 상응하는 직급(지점장=80 정도)으로 매핑).
  - `src/app/api/sync/universal/route.ts:56-57`의 하드코딩된 `>= 5`, `>= 4`도 동일하게 재보정.
  - grep으로 `permission_level` 쓰는 나머지 파일들(총 19개, `src/app/[lang]/mobile/settings/page.tsx`, `src/app/[lang]/board/notice/page.tsx`, `src/hooks/useApprovalDashboard.ts`, `src/contexts/auth/useAuthState.ts`, `src/app/[lang]/login/page.tsx`, `src/app/api/companies/branches/route.ts`, `src/utils/apiAuth.ts`, `src/app/api/companies/delete/route.ts`, `src/app/api/companies/join/route.ts`, `src/app/api/companies/create-personal/route.ts`, `src/app/api/auth/register-master/route.ts`, `src/app/api/auth/leave-company/route.ts`)를 전부 확인해서 1~8 스케일을 가정하는 비교가 있으면 RankWeight 스케일로 고치세요. 단순히 필드 존재여부만 체크(`if (!permission_level)` 등)하는 곳은 안 건드려도 됩니다.

### 3. 기존 UI 대체
- `src/components/dashboard/MasterSecurityControlCard.tsx`와 `src/app/api/settings/rbac/route.ts` — **완전히 제거**하세요(대시보드에서 이 카드를 렌더링하는 부분도 같이 제거). 이 카드를 쓰던 대시보드 페이지에서 import/렌더링 참조를 깨끗하게 정리하세요.
- `src/components/settings/PermissionPolicySection.tsx`와 `src/app/api/settings/permissions/route.ts` — **완전히 제거**하세요. 이 섹션이 있던 설정 페이지에서도 참조 정리.
- 두 컴포넌트가 쓰던 `Companies/{cc}.rbac_permissions`, `Companies/{cc}.default_staff_permissions` 필드는 이제 안 씁니다(기존 값이 남아있어도 무해하니 마이그레이션 삭제는 안 해도 됨).

### 4. 신규 UI: 임직원 권한 매트릭스
- 위치: `src/components/StaffManagement.tsx`의 "👥 임직원 권한 승인 및 관리" 섹션 안에 새 서브섹션으로 추가(신규 컴포넌트 `src/components/staff/RankPermissionMatrix.tsx` 정도로 분리해서 만드세요, 200줄 세분화 원칙 준수).
- UI: 세로축 10개 직급 × 가로축 5개 모듈 체크박스 그리드. 회사의 현재 `rankPermissionMatrix`를 로드해서 표시, 체크박스 변경 시 즉시 또는 저장버튼으로 해당 회사 문서에 반영.
- **수정 권한 제한**: 이 매트릭스 자체를 수정할 수 있는 사람은 `role === 'master'` 이거나 `rank`가 `이사` 또는 `대표`인 사용자만입니다(RankWeight로 표현하면 90 이상, 즉 `RankWeight[user.rank] >= 90`). 그 외(지점장 포함)는 이 매트릭스 UI 자체를 읽기 전용으로 보이거나 아예 숨기세요.
- **지점장 예외**: `지점장`(RankWeight 80)은 이 회사 전체 매트릭스는 못 건드리지만, 기존에 이미 있는 "직원 개별 상세권한"(`custom_permissions`, `StaffCardModal.tsx`)은 **자기 지점(`branch`) 소속 직원에 한해서만** 계속 편집 가능해야 합니다. 이 개별 편집 화면에 지점 스코프 체크(수정하려는 대상 직원의 `branch`가 본인의 `branch`와 같은지, 또는 본인이 `master`/`이사`/`대표`인지)가 없다면 추가하세요.

### 5. 마이그레이션 (신규 API 라우트: `src/app/api/settings/rank-permissions/route.ts`)
- `GET`: 회사의 `rankPermissionMatrix`를 반환. 만약 문서에 이 필드가 아직 없으면(마이그레이션 전 회사), 기존 `permissionSettings.defaultWriteRankLevel` 값을 읽어서 즉석에서 매트릭스로 변환해 반환하세요(예: 기존 임계값이 40(과장)이었다면 RankWeight 40 이상인 직급(과장~대표)은 5개 모듈 전부 true, 그 미만(사원/주임/대리)은 전부 false로 변환). 이 변환 로직은 GET 시점에 계산만 하고, 실제 DB 저장은 사용자가 한 번이라도 매트릭스를 수정해서 PUT/POST 할 때 이루어지면 됩니다(lazy migration).
- `PUT`/`POST`: 새 매트릭스 전체 또는 특정 `[rank][module]` 값을 저장. **호출자가 `role==='master'` 또는 `RankWeight[rank] >= 90`인지 서버에서도 반드시 재검증**하세요(클라이언트 가드만 믿지 마세요).
- **테넌트 격리**: 이 라우트를 포함해 아래 6번의 모든 라우트에서, 인증된 사용자의 `company_code`와 요청이 다루려는 대상 리소스의 회사코드가 다르면 무조건 403으로 차단하세요(다른 회사 데이터/권한에 절대 접근 불가). 기존 `src/app/api/inventory/items/route.ts`의 `if (userDoc.data()?.company_code !== companyCode) return 403` 패턴을 그대로 재사용하면 됩니다.

### 6. 서버측 실제 강제 (지금까지 전무했던 부분)
`src/utils/permissions.ts`에 새 함수를 추가하세요, 예:
```ts
export async function checkWritePermission(uid: string, companyCode: string, moduleKey: keyof UserPermissions): Promise<boolean>
```
— 호출된 사용자의 `custom_permissions[moduleKey]`가 명시적으로 true/false면 그걸 우선 적용, undefined면 회사의 `rankPermissionMatrix[user.rank][moduleKey]`를 조회해서 반환(2번 항목의 lazy-migration 변환 로직도 여기서 재사용). master/admin은 프리패스(기존 로직 유지).

이 함수를 아래 라우트들에 추가하세요(지금은 권한체크가 아예 없거나, 있어도 방식이 제각각인 곳들):
- `src/app/api/finance/journal-entries/route.ts` — `canWriteFinance` 체크 추가 (현재 전무)
- `src/app/api/production/orders/route.ts` — `canWriteProduction` 체크 추가 (현재 전무)
- `src/app/api/scm/purchase-orders/approve/route.ts` — `canWriteSales`(발주 등록) 또는 `canApproveOrders`(승인) 체크 추가. **주의**: 이 라우트는 이미 자체적인 결재선 권한 로직(본인상신 금지, 지점장/HQ 직권승인, 대리결재 등)이 있습니다 — 이건 그대로 두고, 매트릭스 체크는 그 로직 앞에 "애초에 이 사람이 결재 관련 액션을 할 수 있는 직급인가"를 걸러주는 추가 게이트로 넣으세요. 기존 세부 로직을 대체하지 마세요.
- `src/app/api/inventory/stock-adjust/route.ts`, `src/app/api/inventory/items/route.ts`, `src/app/api/inventory/folders/route.ts` — `canManageWarehouse` 체크 추가 (현재 전무)
- `src/app/api/sync/universal/route.ts:52-57` — 기존 하드코딩된 `permission_level >= 5`/`>= 4` 비교를 제거하고 `checkWritePermission()` 호출로 교체.

## 하지 말 것
- COBIL-admin(관리자 앱)은 이번 범위에 포함하지 마세요 — 별개 시스템입니다.
- 개별 직원 오버라이드(`custom_permissions`)의 우선순위 로직(명시적 true/false가 항상 매트릭스보다 우선) 자체는 건드리지 마세요, 유지만 하세요.
- `src/app/api/scm/purchase-orders/approve/route.ts`의 기존 결재선 로직(자기상신금지, 대리결재 24시간 규칙, 직권승인 등)은 절대 삭제/변경하지 마세요.

## 검증
1. `npx eslint --max-warnings=0` / `npx tsc --noEmit` — 변경/신규 파일 전부.
2. 테스트 회사에서: 매트릭스로 "과장" 직급의 `canWriteFinance`를 꺼봤을 때, 실제로 그 직급 사용자가 `/api/finance/journal-entries` 호출 시 403이 나는지 확인(서버 강제가 실제로 작동하는지가 이번 작업의 핵심이므로 반드시 실기기/실API 테스트).
3. `master`/`이사`/`대표`가 아닌 사용자(예: 부장)가 매트릭스 저장 API를 직접 호출했을 때 403 나는지 확인.
4. 지점장이 다른 지점 직원의 개별 상세권한을 수정 시도했을 때 막히는지, 자기 지점 직원은 되는지 확인.
5. 다른 회사(companyCode)의 매트릭스나 데이터를 요청 조작으로 건드리려 했을 때 403 나는지 확인(테넌트 격리).
6. 기존 회사(마이그레이션 전)가 GET 호출 시 기존 임계값 기반으로 정상 변환된 매트릭스를 받는지 확인.
7. `MasterSecurityControlCard`, `PermissionPolicySection` 관련 코드가 완전히 제거되고 빌드가 깨지지 않는지 확인.
8. 결과를 요약 보고하세요.
