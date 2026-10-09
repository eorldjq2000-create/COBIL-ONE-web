# REPORT PX-3: 택배 계약 API 및 업체 컨텍스트 구현 (Attempt 2)

## 1. 수정 및 생성 파일 목록 (owns 대조)
수정 및 생성된 파일은 `PLAN.md`의 `owns` 범위와 100% 일치합니다.

- `src/lib/logistics/parcel/canManageParcelContract.ts` (수정: 서버 권한 판정 checkWritePermission 위임, custom_permissions 직접 읽기 및 주석 완전 제거)
- `src/lib/logistics/parcel/canManageParcelContract.test.ts` (수정: async canViewParcelContracts 및 checkWritePermission 모의 검증)
- `src/lib/logistics/parcel/contractInput.ts` (1차 구현 유지)
- `src/lib/logistics/parcel/contractInput.test.ts` (1차 구현 유지)
- `src/lib/logistics/parcel/carrierSecret.ts` (1차 구현 유지)
- `src/lib/logistics/parcel/carrierSecret.test.ts` (1차 구현 유지)
- `src/lib/logistics/issue/providerContext.server.ts` (1차 구현 유지)
- `src/lib/logistics/issue/providerContext.server.test.ts` (1차 구현 유지)
- `src/services/logistics/carrierContracts.ts` (1차 구현 유지)
- `src/services/logistics/carrierContracts.test.ts` (1차 구현 유지)
- `src/services/logistics/carrierContractCheck.ts` (1차 구현 유지)
- `src/services/logistics/carrierContractCheck.test.ts` (1차 구현 유지)
- `src/app/api/logistics/parcel/contracts/route.ts` (수정: await canViewParcelContracts 비동기 호출)
- `src/app/api/logistics/parcel/contracts/route.test.ts` (수정: checkWritePermission 모의 및 창고 권한자 분기 검증)
- `src/app/api/logistics/parcel/contracts/[code]/route.ts` (1차 구현 유지)
- `src/app/api/logistics/parcel/contracts/[code]/route.test.ts` (1차 구현 유지)
- `src/app/api/logistics/parcel/contracts/[code]/deactivate/route.ts` (1차 구현 유지)
- `src/app/api/logistics/parcel/contracts/[code]/check/route.ts` (1차 구현 유지)
- `src/app/api/logistics/parcel/contracts/[code]/check/route.test.ts` (1차 구현 유지)
- `src/lib/audit/accessLogScope.ts` (1차 구현 유지: `'/api/logistics/parcel'` 등록)
- `src/app/api/logistics/carriers/route.ts` (1차 구현 유지: `CarrierContracts` 기반 조회)
- `src/app/api/logistics/carriers/route.test.ts` (수정: 지워졌던 BUG 회귀 테스트 원문 그대로 복원)
- `src/app/api/logistics/carriers/route.honest.test.ts` (신규: CJ·우체국 정직성 단언 라우트 시험으로 이전)
- `src/lib/scm/carriers/honest.test.ts` (1차 구현 유지: koreaPost 직접 호출부 제거 및 DHL/FedEx 정상 단언 유지)
- `src/lib/scm/carriers/koreaPost.ts` (삭제 상태 유지)
- `REPORT_PX-3.md` (수정)

## 2. 권한 근거 조사 결과 (canManageWarehouse 저장 위치)
Grep 검색 결과 `canManageWarehouse` 권한은 아래 위치들에 저장 및 판정됩니다:
- `src/utils/permissions/serverPermissions.ts:152` (`checkWritePermission` - 서버 종합 권한 판정 진입점)
- `src/utils/permissions/serverPermissions.ts:15` (`Users/{uid}` 문서)
- `src/utils/permissions/serverPermissions.ts:60` (`Companies/{company_code}` 문서의 `rankPermissionMatrix`)
- `src/utils/permissions/serverPermissions.ts:40` (`Companies/{company_code}/Departments` 서브컬렉션 문서의 `allowed_modules`)
- 타입 및 스키마 선언:
  - `src/contexts/auth/types.ts:28` (`canManageWarehouse?: boolean;`)
  - `src/utils/permissions/types.ts:9` (`'canManageWarehouse'`)
  - `src/utils/permissions/clientPermissions.ts:14` (`'canManageWarehouse'`)
  - `src/validators/rankPermissions.schema.ts:25` (`canManageWarehouse: z.boolean()`)
  - `src/components/staff/departments/constants.ts:5` (`{ key: 'canManageWarehouse', label: '창고/재고' }`)

## 3. verify 실행 결과 및 완료 판정
- 검증 명령: `verify` 파이프라인 (error-leak-guard, kst-guard, portal-auth-points, view-inline-guard, tsc --noEmit, eslint, vitest, line-guard, anti-cheat grep)
- 전체 판정: **PASS (exit code 0)**

### verify 끝 10줄
```text
 Test Files  90 passed (90)
      Tests  639 passed (639)
   Start at  05:11:53
   Duration  7.23s (transform 7.13s, setup 0ms, import 55.83s, tests 3.24s, environment 16ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
exit code: 0
```

## 4. 미처리 항목 및 범위 밖 사항
- 미처리 항목: 없음 (100% 완료)
- 범위 밖이라 안 고친 것: 없음 (owns 외 파일 수정 0건)
