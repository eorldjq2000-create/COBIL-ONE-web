# REPORT_LOC1 — 보관위치 마스터 구현 보고서

## 1. 작업 개요 및 수정 파일 목록 (owns 대조)
PLAN.md 에 정의된 `owns` 범위 내 파일만 정확히 생성 및 수정되었습니다 (BOM 없음, 전 파일 200줄 이하).

- `src/lib/inventory/locations/locationTypes.ts` (신규: LocationMaster 타입, Zod strict 스키마, 오류 코드)
- `src/lib/inventory/locations/locationCode.ts` (신규: trim/내부공백제거/대문자/정규식 ^[A-Z0-9-_.]{1,30}$ 위치 코드 정규화 및 오류 처리)
- `src/lib/inventory/locations/locationCode.test.ts` (신규: 코드 정규화 단위 테스트 9종)
- `src/services/inventory/locationService.ts` (신규: createLocation/updateLocation/listLocations 엄격 트랜잭션, 예약 문서 관리, 지점 격리)
- `src/services/inventory/locationService.test.ts` (신규: 엄격 tx 목 기반 reads-before-writes 및 쓰기 횟수 단언, 지점/예약 불변식 테스트 9종)
- `src/app/api/inventory/locations/route.ts` (신규: GET 목록 조회 및 POST 생성 API, 고정 오류 메시지 및 코드 마스킹)
- `src/app/api/inventory/locations/[id]/route.ts` (신규: PATCH 위치 수정 API, 예약 문서 트랜잭션 원자적 교체/유지)
- `src/app/api/inventory/locations/route.test.ts` (신규: 401 미인증, 403 권한 부족 및 서비스 0회 호출, 400 zod/파라미터 검증 테스트 9종)
- `src/components/warehouse/locations/LocationManagerModal.tsx` (신규: ModalPortal 기반 보관위치 관리 모달, 인라인 수정, 비활성화/재사용)
- `src/components/warehouse/locations/useLocations.ts` (신규: 창고 보관위치 조회/추가/수정/상태변경 React 훅)
- `src/components/warehouse/locations/locationManager.logic.ts` (신규: 오류 코드 switch 리터럴 t() 매핑, 메모리 정렬, 클라이언트 정규화 미리보기)
- `src/components/warehouse/locations/locationManager.logic.test.ts` (신규: 오류 매핑, 정렬, 코드 미리보기 단위 테스트 7종)
- `src/components/inventory/WarehouseHeader.tsx` (수정: canManageWarehouse 권한자에게 '보관위치 관리' 버튼 및 모달 연동, 196줄)
- `src/locales/ko.json` (수정: 보관위치 관리 관련 18개 신규 다국어 키 추가)
- `src/locales/en.json` (수정: 영문 번역 18개 키 동기화)
- `src/locales/ja.json` (수정: 일문 번역 18개 키 동기화)
- `src/locales/zh.json` (수정: 중문 번역 18개 키 동기화)
- `REPORT_LOC1.md` (본 보고서)

## 2. 권한 및 지점 검사 확인 결과 (PLAN §3 요구사항 답변)
- **창고 조회(GET) 권한 규칙 확인**:
  `src/utils/permissions/viewPermissions.ts` 내에 `'canViewWarehouse'` ViewKey(기본 레벨 1, core 모듈 기본 허용)가 정의되어 있음을 확인하였습니다.
  따라서 `checkViewPermission(uid, cc, 'canViewWarehouse', adminDb, userData)`를 호출하여 창고 조회 권한을 검증하도록 구현하였습니다.
- **창고 쓰기(POST·PATCH) 권한**:
  `userData.role === 'master' || userData.role === 'admin' || checkWritePermission(uid, cc, 'canManageWarehouse', adminDb)`로 검증합니다.
- **지점 격리 검사**:
  `readBranchSwitch(db, cc)`가 켜져 있고 호출자가 전사(`isCompanyWide(actor)`)가 아닌 경우, 창고 `branch_uid`가 `allowedBranchUids(actor)`에 포함되지 않으면 403 `BRANCH_FORBIDDEN`을 반환하며 트랜잭션 쓰기를 발생시키지 않습니다.

## 3. verify 실행 결과 및 완료 판정 (Exit Code 0)
PLAN.md 에 정의된 verify 명령 전체가 단 한 번의 실패 없이 정상 통과(Exit Code 0)했습니다:

```
Test Files  6 passed (6)
Tests  37 passed (37)
Start at  01:48:05
Duration  8.85s (transform 770ms, setup 0ms, import 10.99s, tests 3.05s, environment 1ms)
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js
[i18n-checker] Currently registered translation keys count: 7555
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목 및 특이사항
- 처리하지 못한 항목: 없음 (모든 항목 완벽 구현)
- 범위 밖이라 안 고친 사항: 없음 (LOC2 몫인 품목 보관위치 참조 연결은 건드리지 않음)
