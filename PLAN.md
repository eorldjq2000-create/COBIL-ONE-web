# 권한 시스템 정합성 수정 — Batch 1 (백엔드/로직)

사장님이 지적한 5가지 권한설정 문제 중 로직/백엔드에 해당하는 부분입니다. UI 통합(탭 묶기, 실효권한 미리보기, 개인별 권한 편집 화면)은 이 배치가 검증된 뒤 Batch 2로 별도 진행합니다.

## Context

- 핵심 권한 로직: `src/utils/permissions.ts` (`hasPermission` 클라이언트용, `checkWritePermission` 서버용, `WRITE_PERMISSION_KEYS` 단일 진실 소스).
- 랭크 상수: `src/constants/rankWeight.ts` (`RankType`, `RankWeight`, 사원10~대표100).
- 부서 기능(방금 완성): `src/app/api/hr/departments/route.ts` — `Departments/{dept_id}.allowed_modules: string[]`, `Users/{uid}.dept_ids: string[]`. **지금까지는 이 allowed_modules가 `checkWritePermission`에 전혀 연동되어 있지 않았습니다.** 이번 배치에서 실제로 연동합니다.
- WORM 감사로그 공용 헬퍼: `src/lib/audit/wormLogger.ts`의 `logWORMEvent()`.
- work_type 필드(`useStaffManagement.ts`의 `WorkType = '근무자' | '퇴직자' | '프리랜서' | '알바'`)는 `Users.work_type`에 저장, `rank`(직급)와 완전히 독립적으로 관리되고 있어 지금은 퇴직자에게도 대표 직급을 줄 수 있는 상태입니다.

## 목표

### 1. `checkWritePermission()`에 부서 범위(department scope) 연동 — `src/utils/permissions.ts`

기존 우선순위(테넌트격리 → master/admin 프리패스 → custom_permissions 명시값 → rankPermissionMatrix → 레거시 threshold 폴백)에서, **custom_permissions 체크(2번)와 rankPermissionMatrix 체크(3번) 사이에** 다음 로직을 삽입하세요:

```
// custom_permissions가 명시적 true/false가 아니면 (undefined) 여기 도달
const userRankWeight = userRank ? RankWeight[userRank] : 0;

// 지점장(80) 이상은 부서 범위 체크를 우회 (기존 합의: 이사+/master=전사, 지점장=자기지점 내에서 부서범위 우회)
if (userRankWeight < RankWeight["지점장"]) {
  const deptIds: string[] = Array.isArray(userData.dept_ids) ? userData.dept_ids : [];
  if (deptIds.length > 0) {
    // 소속된 모든 부서의 allowed_modules 합집합 조회
    const deptDocs = await adminDb.collection('Companies').doc(company_code)
      .collection('Departments').where('__name__', 'in', deptIds.slice(0, 10)).get();
    // (참고: Firestore 'in' 쿼리는 최대 10개 제한 — deptIds가 10개 넘는 경우는 Promise.all(getAll)로 처리)
    const allowedUnion = new Set<string>();
    deptDocs.forEach(d => (d.data().allowed_modules || []).forEach((m: string) => allowedUnion.add(m)));
    if (!allowedUnion.has(moduleKey)) return false; // 소속 부서 중 어디에도 이 모듈이 허용되지 않으면 차단
  }
  // deptIds가 아예 없는 사용자(아직 어떤 부서에도 배정 안 됨)는 부서범위 제한을 적용하지 않고 그대로 매트릭스로 진행 (하위호환)
}
```

- 정확한 Firestore 쿼리 방식(`in` vs `Promise.all`)은 판단해서 구현하세요. dept_ids가 10개를 넘는 실사용 케이스는 거의 없겠지만, 안전하게 처리하세요.
- 이 로직은 **서버(`checkWritePermission`)에만** 넣습니다. 클라이언트 `hasPermission()`은 이번 배치에서 건드리지 마세요 (Batch 2의 실효권한 미리보기는 별도 서버 API로 계산할 예정이라 클라이언트 함수 변경이 필요 없습니다).
- 이 함수를 호출하는 기존 API 라우트들은 코드 변경 없이 자동으로 새 로직의 영향을 받습니다 — 그 라우트들을 직접 건드리지 마세요.

### 2. "회사 전체 조회 범위" 판정 통일 — 새 헬퍼 + 8개 파일 교체

`src/utils/permissions.ts`에 새 헬퍼를 추가하세요:

```typescript
// 지점 조회 범위 판정 (쓰기 권한 매트릭스와는 별개 축 — 이사 이상/master는 전사 조회, 그 외는 자기 지점만)
export function isCompanyWideScope(rank: RankType | undefined, role: string | undefined): boolean {
  if (role === 'master' || role === 'admin') return true;
  if (!rank) return false;
  return RankWeight[rank] >= RankWeight["이사"];
}
```

다음 8개 파일에서 `rank === '대표' || role === 'master'` (또는 동등한 하드코딩된 지점 조회범위 분기)를 전부 이 `isCompanyWideScope(appUser?.rank, appUser?.role)` 호출로 교체하세요:

1. `src/hooks/useWarehouseTransactions.ts` (약 66번 줄)
2. `src/hooks/useSalesDashboard.ts` (약 195번 줄의 `isMaster` — **21~23번 줄의 `role === 'master'` 단독 체크(쓰기권한용)는 건드리지 마세요**, 그건 의도된 정상 동작입니다)
3. `src/hooks/useProduction.ts` (약 29번 줄의 `isDirectorOrAbove`, 약 85번 줄의 `isMaster` — **27~28번 줄의 `hasPermission()` 기반 `canWriteProduction` 체크는 건드리지 마세요**)
4. `src/hooks/useMydbDashboard.ts` (약 253번 줄의 `isMaster` — **107번 줄의 `isUserCEO`는 단순 UI 표시 플래그이니 건드리지 마세요**)
5. `src/hooks/useClientsContent.ts` (약 69, 100번 줄 — **56번 줄의 `role === 'master'` 단독 체크는 건드리지 마세요**)
6. `src/hooks/useBranchTransfer.ts` (약 78번 줄)
7. `src/hooks/useSidebarWarehouse.ts` (약 69번 줄의 `isMaster` **그리고** 68번 줄의 `isHQAuth`도 같이 통일하세요 — 이 파일은 현재 두 플래그가 서로 다른 기준(`role==='master'` 단독 vs `rank==='대표'||role==='master'`)을 쓰고 있어서 master가 아닌 대표가 화면마다 다른 접근범위를 보는 실제 버그가 있습니다. 두 곳 다 `isCompanyWideScope()` 하나로 통일하세요)
8. `src/hooks/useHrDashboard.ts` (약 104번 줄의 `isDirectorOrAbove` → `isCompanyWideScope()`로 교체. **103번 줄의 `canViewAllPayroll`도 같은 헬퍼로 교체**하되, 이건 "전사 지점" 축이 아니라 "전직원 급여 조회 vs 본인 급여만" 축이지만 지금 하드코딩 패턴이 동일하니 같은 헬퍼로 통일해도 의미상 문제없습니다)

이 변경은 **동작을 바꾸지 않습니다** (대표는 RankWeight 100 ≥ 이사 90이라 결과가 동일) — 단지 8곳에 흩어진 하드코딩을 하나의 함수로 통일해서 `useSidebarWarehouse.ts`의 불일치 버그를 없애는 것이 목적입니다.

### 3. work_type 기반 직급 고정 — 서버(`api/hr/staff/route.ts`) + 클라이언트(`StaffTable.tsx`)

**서버**: `api/hr/staff/route.ts`의 직원 정보 수정(PATCH) 핸들러에서, 요청에 포함된 `work_type`이 `'퇴직자' | '프리랜서' | '알바'` 중 하나이거나(신규 지정) 또는 DB상 기존 `work_type`이 이미 그 중 하나인 상태로 `rank`를 사원 외의 값으로 바꾸려는 요청이 오면:
- `rank`를 강제로 `'사원'`으로 덮어써서 저장하세요 (요청값 무시).
- 그리고 **work_type이 이번 요청으로 새롭게 저 3개 상태 중 하나로 "전환"되는 경우**(기존 work_type과 다름), 같은 트랜잭션/배치에서 추가로:
  - `Users/{uid}.dept_ids`를 빈 배열로 초기화하고, 그 사람이 `member_uids`에 들어있는 모든 `Departments` 문서에서 해당 uid를 제거하세요(batch write). 그 사람이 어떤 부서의 `head_uid`였다면 그 부서의 `head_uid`도 `null`로 초기화하세요.
  - `Users/{uid}.custom_permissions`를 삭제(`FieldValue.delete()`)하세요.
  - `logWORMEvent()`를 호출해서 `actionType: 'UPDATE'`, `targetModule: 'Users'`, `targetId: uid`, `changesBefore`(이전 rank/dept_ids/custom_permissions), `changesAfter`(초기화된 값들)를 기록하세요.
- work_type이 이미 저 3개 상태 중 하나로 유지되는 상태에서 `rank`만 사원이 아닌 값으로 바꾸려는 요청이 오면 400 에러로 거부하세요("퇴직자/프리랜서/알바는 직급을 변경할 수 없습니다" 등 명확한 메시지).

**클라이언트**: `StaffTable.tsx`의 직급 `<select>`에서, 해당 행의 `work_type`이 저 3개 상태 중 하나면 셀렉트를 `disabled`로 만들고 값은 항상 "사원"으로 표시하세요(서버가 강제하는 것과 UI가 일치하도록).

### 4. RankPermissionMatrix 저장 시 WORM 감사로그

직급별 권한 매트릭스를 저장하는 API 라우트(`/api/settings/rank-permissions` 또는 동등한 라우트 — 정확한 경로는 코드에서 확인하세요)에서 저장 성공 시 `logWORMEvent()`를 호출해서 `actionType: 'UPDATE'`, `targetModule: 'RankPermissionMatrix'`, `targetId: company_code`, `changesBefore`/`changesAfter`(변경 전후 매트릭스 전체 또는 diff)를 기록하세요.

또한 개인별 `custom_permissions`를 저장하는 라우트(`api/hr/staff/route.ts`의 해당 액션)에서도 저장 성공 시 `logWORMEvent()`를 호출해서 `actionType: 'UPDATE'`, `targetModule: 'CustomPermissions'`, `targetId: uid`, `changesBefore`/`changesAfter`를 기록하세요. (단, 3번 항목에서 이미 넣은 자동 초기화 로그와 별개로, 관리자가 직접 개인권한을 편집해서 저장하는 일반적인 경우에 대한 로그입니다.)

## 하지 말 것

- `hasPermission()` (클라이언트 함수) 자체는 이번 배치에서 로직 변경 없음 — 시그니처에 손대지 마세요.
- `RankPermissionMatrix.tsx`, `DepartmentManagementSection.tsx`, `StaffCardModal.tsx` 등 UI 컴포넌트는 이번 배치에서 건드리지 마세요 (Batch 2에서 진행).
- `useSalesDashboard.ts:21-23`, `useClientsContent.ts:56`, `useProduction.ts:27-28`, `useHrDashboard.ts:102`처럼 이미 `hasPermission()`이나 `role==='master'` 단독으로 올바르게 동작 중인 쓰기 권한 체크는 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요 — 제가 직접 검증 후 커밋합니다.

## 검증

1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. `checkWritePermission`에 부서범위 로직이 정확히 "custom_permissions 이후, 매트릭스 이전"에 삽입됐는지, 지점장 이상은 우회하는지, dept_ids가 없는 사용자는 영향받지 않는지 코드로 확인.
4. 8개 파일 전부 `isCompanyWideScope()`로 교체됐는지, 명시된 "건드리지 말 것" 라인들은 그대로인지 diff로 확인.
5. work_type 자동 초기화 로직이 batch write로 부서 member_uids/head_uid까지 정리하는지 확인.
6. WORM 로그가 3곳(부서 자동초기화, 매트릭스 저장, 개인권한 저장)에 실제로 추가됐는지 확인.
7. 결과 보고: 변경된 파일 목록과 각 파일에서 정확히 어떤 로직이 바뀌었는지 요약해주세요.
