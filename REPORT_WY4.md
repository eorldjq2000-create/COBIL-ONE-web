# REPORT_WY4 — 출하 장부 운송장 UI

## 1. 작업 번호별 대비 표

| 번호 | 계약 요구사항 | 구현 내용 및 반영 파일 | 상태 |
|---|---|---|---|
| 1 | `ShipmentRowActions`: 상태가 READY/SHIPPED/PARTIAL_SHIPPED 이고 `canManageWarehouse` 면 `t('운송장')` 버튼 → `WaybillModal`. 기존 로직 불변. | `src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx`: 권한 및 상태 조건 충족 시 `운송장` 버튼 렌더링, 모달 오픈 상태 연동. 기존 확정/배송완료 로직 및 `shipmentRowActions.logic*` 무수정 불변. | 완료 |
| 2 | `WaybillModal`: 택배사 select·번호 input·박스 수·목록·삭제·`운송장 출력`(BS5)·`추적 새로고침`. `mode:'manual'` 안내. 중복 제출 방지. | `src/app/[lang]/orders/shipments/components/WaybillModal.tsx`: 카탈로그 셀렉트, 바코드 스캐너 입력 지원, 박스 수 입력, 운송장 목록 테이블, 개별 삭제, `printWaybills` 연동 출력, 추적 새로고침(수동 모드 토스트 안내), 중복 클릭 방지 플래그 적용. | 완료 |
| 3 | `ShipmentStatusBadge`: `ledgerTrackingView` 칩(미등록/운송장 등록/배송 중/배송 출발/조회 배송완료). `suggestDeliver` 시 배송완료 처리 힌트. | `src/app/[lang]/orders/shipments/components/ShipmentStatusBadge.tsx`: `ledgerTrackingView` 기반 톤/라벨 칩 렌더링, `suggestDeliver` 시 `택배사 배송완료 확인 — 배송 완료 처리하세요` 힌트 표기. 리터럴 i18n 적용. | 완료 |
| 4 | `types.ts`: 새 선택 필드 추가 (기존 필드 변경 금지). | `src/app/[lang]/orders/shipments/components/types.ts`: `Shipment` 인터페이스에 `waybills`, `tracking_numbers`, `carrier_code`, `tracking_status`, `tracking_source`, `tracking_checked_at` 선택 필드 추가. 기존 필드 무변경. | 완료 |
| 5 | `waybillForm.logic.ts`: 폼 검증 → 필드 에러, 제출 payload 생성, 서버 에러 코드 매핑, 구형 문서 표시. | `src/app/[lang]/orders/shipments/components/waybillForm.logic.ts`: `validateWaybillForm`, `buildWaybillPayload`, `waybillErrorMessage`, `getDisplayWaybills` 순수 함수 구현 (200줄 이하). | 완료 |

## 2. 변형 입력 테스트 목록 (`waybillForm.logic.test.ts`)

- 택배사 미선택 (빈값/공백) 시 에러 반환 (`MSG_SELECT_CARRIER`)
- 번호 빈값 및 공백 (`MSG_ENTER_TRACKING_NO`)
- 번호 하이픈만 있는 경우 (`MSG_INVALID_TRACKING_NO`)
- 번호 한글 포함 (`MSG_INVALID_TRACKING_NO`)
- 번호 7자 (8자 미만) (`MSG_INVALID_TRACKING_NO`)
- 번호 21자 (20자 초과) (`MSG_INVALID_TRACKING_NO`)
- 번호 하이픈 포함 정상 입력은 허용 및 유효 판정
- 이미 등록된 번호(클라 중복) 방어 (`MSG_DUPLICATE_CLIENT`)
- boxes 빈값/공백/undefined (`MSG_INVALID_BOXES`)
- boxes 0 (숫자 또는 문자열) (`MSG_INVALID_BOXES`)
- boxes 소수 (숫자 또는 문자열) (`MSG_INVALID_BOXES`)
- boxes 정상 정수 (1~99)
- 하이픈 제거 및 정상 payload 생성 (`buildWaybillPayload`)
- 서버 코드 매핑 - `DUPLICATE_TRACKING`
- 서버 코드 매핑 - `INVALID_STATUS`
- 알 수 없는 코드 → 일반 문구 또는 serverError
- 신규 문서 `waybills` 배열 우선 반환 (`getDisplayWaybills`)
- 구형 문서 (`tracking_number`, `carrier_name`만 있는 경우)
- 구형 문서 (`invoice_no`, `carrier`만 있는 경우)
- 운송장 정보가 전혀 없는 문서

## 3. verify 실행 결과 (끝 10줄)

```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7148
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (663) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- exit code: 0
