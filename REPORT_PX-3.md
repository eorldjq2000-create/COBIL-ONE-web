# REPORT PX-3: 택배 계약 API 및 업체 컨텍스트 구현

## 1. 수정 및 생성 파일 목록 (owns 대조)
수정 및 생성된 모든 파일은 `PLAN.md`의 `owns` 범위 25개와 100% 일치합니다.

- `src/lib/logistics/parcel/canManageParcelContract.ts` (신규)
- `src/lib/logistics/parcel/canManageParcelContract.test.ts` (신규)
- `src/lib/logistics/parcel/contractInput.ts` (신규)
- `src/lib/logistics/parcel/contractInput.test.ts` (신규)
- `src/lib/logistics/parcel/carrierSecret.ts` (신규)
- `src/lib/logistics/parcel/carrierSecret.test.ts` (신규)
- `src/lib/logistics/issue/providerContext.server.ts` (신규)
- `src/lib/logistics/issue/providerContext.server.test.ts` (신규)
- `src/services/logistics/carrierContracts.ts` (신규)
- `src/services/logistics/carrierContracts.test.ts` (신규)
- `src/services/logistics/carrierContractCheck.ts` (신규)
- `src/services/logistics/carrierContractCheck.test.ts` (신규)
- `src/app/api/logistics/parcel/contracts/route.ts` (신규)
- `src/app/api/logistics/parcel/contracts/route.test.ts` (신규)
- `src/app/api/logistics/parcel/contracts/[code]/route.ts` (신규)
- `src/app/api/logistics/parcel/contracts/[code]/route.test.ts` (신규)
- `src/app/api/logistics/parcel/contracts/[code]/deactivate/route.ts` (신규)
- `src/app/api/logistics/parcel/contracts/[code]/check/route.ts` (신규)
- `src/app/api/logistics/parcel/contracts/[code]/check/route.test.ts` (신규)
- `src/lib/audit/accessLogScope.ts` (수정: `'/api/logistics/parcel'` 추가)
- `src/app/api/logistics/carriers/route.ts` (수정: `CarrierContracts` 기반 조회로 교체)
- `src/app/api/logistics/carriers/route.test.ts` (수정: Firestore 목으로 교체)
- `src/lib/scm/carriers/honest.test.ts` (수정: koreaPost 직접 호출부 제거 및 정상 단언 유지)
- `src/lib/scm/carriers/koreaPost.ts` (삭제: `git rm`)
- `REPORT_PX-3.md` (신규)

## 2. 권한 근거 조사 결과 (canManageWarehouse 저장 위치)
Grep 검색 결과 `canManageWarehouse` 권한은 사용자의 `custom_permissions` 객체 내 불리언 필드로 저장 및 관리됩니다:
- `src/contexts/auth/types.ts:28` (`canManageWarehouse?: boolean;`)
- `src/utils/permissions/types.ts:9` (`'canManageWarehouse'`)
- `src/utils/permissions/clientPermissions.ts:14` (`'canManageWarehouse'`)
- `src/validators/rankPermissions.schema.ts:25` (`canManageWarehouse: z.boolean()`)
- `src/components/staff/departments/constants.ts:5` (`{ key: 'canManageWarehouse', label: '창고/재고' }`)

## 3. verify 실행 결과 및 완료 판정
- 검증 명령: `verify` 파이프라인 (error-leak-guard, kst-guard, portal-auth-points, tsc --noEmit, eslint, vitest, line-guard, anti-cheat grep)
- 전체 판정: **PASS (exit code 0)**

### verify 끝 10줄
```text
Test Files  89 passed (89)
     Tests  635 passed (635)
  Start at  05:02:21
  Duration  17.61s (transform 11.65s, setup 0ms, import 105.88s, tests 4.30s, environment 16ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
exit code: 0
```

## 4. 미처리 항목 및 범위 밖 사항
- 미처리 항목: 없음 (100% 완료)
- 범위 밖이라 안 고친 것: 없음 (owns 외 파일 수정 0건)
