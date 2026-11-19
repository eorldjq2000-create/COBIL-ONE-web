# PGR107-STAFFSCREEN 보고서

## 1. 수정·추가한 파일 (`owns` 범위 내)
- `src/hooks/staff-management/memberPermissionsApi.ts` (신규, 102줄): `MEMBER_PERMISSION_KEYS`, `toMemberPermissionPayload`, `memberPermissionsPath`, `saveMemberPermissions`, `saveLegacyCustomPermissions`, `permissionSaveErrorMessage`, `useMemberPermissionsLoader` 구현
- `src/hooks/staff-management/memberPermissionsApi.test.ts` (신규, 63줄): P1~P5 단위 테스트
- `src/hooks/staff-management/types.ts:18-20`: `StaffUser` 에 `member_id?: string | null;`, `row_version?: number;` 추가
- `src/hooks/useStaffManagement.ts:13,24,92,119-127`: `useMemberPermissionsLoader` 연결, `member_id` 매핑 추가, `member_id` 분기 저장 및 `permissionSaveErrorMessage` 적용
- `src/components/staff/edit-modal/WritePermTab.tsx:7-9`: `canWritePurchase`, `canWriteLogistics` 추가
- `src/components/staff/EffectivePermissionModal.tsx:6-10,18-20,34,42-81`: `user.member_id` 분기 `v2Fetch` 조회 및 `server_grant` 라벨 추가
- `src/components/staff/__tests__/staffPermissionsV2.ui.test.tsx` (신규, 128줄): H1~H6 UI 훅 테스트
- `src/lib/v2/profilePermissions.ts:47-49`: `canApproveOrders` -> `['approve']`, `canManagePermissions` -> `['admin']`, `writeKeys` -> `['update']`, 그 외 `['read']`
- `src/lib/v2/profilePermissions.test.ts:99-137`: S1~S3 테스트 추가

## 2. `verify` 실행 결과 (exit code 0)
```text
 Test Files  1 passed (1)
      Tests  11 passed (11)
   Start at  00:29:54
   Duration  3.14s (transform 432ms, setup 0ms, import 809ms, tests 2.12s, environment 0ms)


 RUN  v4.1.12 A:/lanes/pgr107-staffscreen

(node:54072) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  3 passed (3)
      Tests  16 passed (16)
   Start at  00:29:59
   Duration  6.18s (transform 441ms, setup 0ms, import 1.33s, tests 1.07s, environment 3.23s)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1446 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```

## 3. 남은 막음
없음
