# REPORT_WY1: 운송장 순수 라이브러리 + 어댑터 인터페이스

## 1. 작업 번호별 대비 표

| 작업 번호 | 항목 | 계약 요구사항 | 구현 파일 및 결과 |
|---|---|---|---|
| 1 | `carriers.ts` | 코드↔표시명↔별칭 표 (CJ, HANJIN, LOTTE, EPOST, LOGEN, DHL, FEDEX, ETC) 및 `resolveCarrier(freeText)` | `src/lib/logistics/waybill/carriers.ts` 구현 완료 (121줄) |
| 2 | `waybill.ts` | `normalizeTrackingNo`, `validateWaybillInput`, `mergeWaybills`, `removeWaybill`, `syncPrimary`, `ledgerTrackingView` | `src/lib/logistics/waybill/waybill.ts` 구현 완료 (195줄) |
| 3 | `adapter.ts` | `WaybillAdapter` 인터페이스, `manualAdapter` (UNKNOWN/manual:true, 네트워크 0회), `selectAdapter` (엄격 불리언 및 유효 키 검증) | `src/lib/logistics/waybill/adapter.ts` 구현 완료 (73줄) |
| 4 | 테스트 | `waybill.test.ts` 및 `adapter.test.ts` 단위 테스트 작성 및 24개 테스트 전체 통과 | `src/lib/logistics/waybill/waybill.test.ts`, `src/lib/logistics/waybill/adapter.test.ts` |

## 2. 변형 입력 테스트 목록

- **번호 정규화 및 변형**:
  - `123-456 7890` 하이픈·공백 제거 정규화
  - `  12345678  ` 앞뒤 공백 제거
  - 8자 미만 (7자: `1234567`) 및 20자 초과 (21자: `123456789012345678901`) 거부 (null 반환)
  - 한글 (`12345678한글`) 및 이모지 (`12345678📦`) 포함 번호 거부 (null 반환)
  - 대소문자 혼합 영숫자 대문자 정규화 (`ab12-34cd-56` -> `AB1234CD56`)
- **boxes 검증 변형**:
  - boxes 0, -1, 1.5, "2", NaN, 100 이상값 전체 거부 (valid: false)
  - 미입력 시 기본값 1, 정상 범위 상한 99 허용
- **운송장 병합 / 삭제 / 동기화 변형**:
  - 대소문자 혼합 중복 (`ab12…` vs `AB12…`) 멱등성 유지 (단일 객체 보존)
  - 최대 20개 허용 및 21번째 운송장 추가 거부 (에러 발생)
  - 존재하지 않는 번호 삭제 시 원본 보존 (길이 및 항목 변화 없음)
  - 빈 배열 `syncPrimary([])` 호출 시 기존 필드 비움 표시 (`tracking_number: ''`, `tracking_numbers: []`, `status: NONE`)
- **장부 표시 및 호환 변형**:
  - 구형 문서 (`invoice_no` 만 있고 `waybills` 없음) 호환 및 정상 표시
  - `DELIVERED` 상태 알림 시 `suggestDeliver: true` 설정 (사람의 수동 출하 확정 유도)
- **어댑터 선택 변형**:
  - `selectAdapter`에 `tracking_enabled: "true"`(문자열) 전달 시 `manualAdapter` 반환
  - `tracking_enabled: true`이나 키가 빈 문자열 또는 공백(`'   '`)인 경우 `manualAdapter` 반환
  - `apiAdapter` 누락 시 `manualAdapter` 반환
  - 유효한 키와 `apiAdapter` 제공 시 `apiAdapter` 정상 선택

## 3. Verify 실행 결과 (끝 10줄)

```
[i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
