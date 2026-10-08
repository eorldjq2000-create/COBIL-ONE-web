# REPORT: WY3 — 추적 갱신 라우트 + 택배 API 어댑터(미검증)

## 1. 작업 번호별 대비 표

| 번호 | 요구사항 | 구현 내용 및 결과 | 상태 |
|---|---|---|---|
| 1 | POST 라우트 & 권한 검증 | `deliver` 라우트와 동일하게 `verifyUser`, `canManageWarehouse` 권한 및 `validateOrderBranchPermission` 지점 격리 검증 구현. 권한 불일치 시 403, 쓰기/외부호출 0회 | 완료 |
| 2 | manual 모드 분기 | `system_config/global_apis` 설정 읽어 `selectAdapter`. `tracking_enabled` false 또는 키 공백/부재 시 manual 모드로 판정하여 200 `{ mode: 'manual', message: '...' }` 반환. 쓰기 0회, 외부호출 0회 | 완료 |
| 3 | api 모드 외부 추적 및 어댑터 | `taekbae.net` API 계약(`fetchWithTimeout` 10초, Bearer 인증 헤더) 준수 어댑터 구현. 응답 매핑 신규 구현(복사 없음). 5xx/타임아웃/비정상 응답 시 `status: 'UNKNOWN'` 처리 및 기존 상태 보존(Mock 폴백 없음) | 완료 |
| 4 | 장부 저장 및 상태 불변(D7) | 운송장별 `status`, `status_text`, `checked_at` 저장. 요약 `tracking_status`는 가장 뒤처진 운송장 기준(하나라도 미배송 시 `IN_TRANSIT`, 전체 완료 시 `DELIVERED`). 출하문서 `status`는 불변 유지 | 완료 |
| 5 | 캐시 (60초 재호출 방지) | `tracking_checked_at` 기준 60초 이내 재호출 시 외부 API 호출 및 DB 쓰기 없이 캐시 응답(200 `{ cached: true }`) 반환 | 완료 |
| 6 | 보안 및 키 누출 방지 | `tracking_api_key` 등 시크릿 키는 응답 본문, 로그, 에러 메시지에 일절 노출되지 않도록 마스킹 및 제외 | 완료 |

## 2. 변형 입력 테스트 목록

`src/app/api/logistics/shipments/[id]/tracking-refresh/route.test.ts`:
1. `권한 없음/타 지점 접근 거부 시 403 및 쓰기 0회`
2. `취소(CANCELED) 문서는 409 반환 및 쓰기 0회`
3. `운송장 정보가 없으면 409 반환 및 쓰기 0회`
4. `60초 이내 재호출 시 외부 API 호출 없이 캐시 응답`
5. `manual 모드인 경우 200 {mode: manual} 반환 및 쓰기/외부호출 0회`
6. `tracking_enabled true이나 키 공백 시 manual 판정 및 쓰기 0회`
7. `외부 API 5xx/타임아웃 시 UNKNOWN 상태 및 기존 상태 유지`
8. `응답이 배송완료 시 요약 DELIVERED 및 shipment status 불변`
9. `다박스 중 일부만 배송완료 시 요약은 IN_TRANSIT`

`src/lib/logistics/waybill/apiAdapter.test.ts`:
1. `기본 apiAdapter 인스턴스가 존재하며 mode는 api이다`
2. `mapTaekbaeNetToTrackResult: 배송완료 (is_final + code: delivered) 매핑`
3. `mapTaekbaeNetToTrackResult: 배송출발 (code: out_for_delivery) 매핑`
4. `mapTaekbaeNetToTrackResult: 이동중 (code: in_transit 또는 events 존재) 매핑`
5. `mapTaekbaeNetToTrackResult: 접수/등록 (code: at_pickup 또는 registered) 매핑`
6. `mapTaekbaeNetToTrackResult: 알 수 없는 상태인 경우 UNKNOWN 매핑`
7. `summarizeTrackingStatus: 빈 목록은 NONE`
8. `summarizeTrackingStatus: 모두 DELIVERED면 요약은 DELIVERED`
9. `summarizeTrackingStatus: 다박스 중 일부만 DELIVERED이면 IN_TRANSIT (가장 뒤처진 기준)`
10. `summarizeTrackingStatus: 모두 UNKNOWN이면 UNKNOWN`
11. `createTaekbaeNetAdapter.track: 정상 200 응답 시 매핑된 결과 반환 및 헤더에 키 전달 (키는 결과에 미노출)`
12. `createTaekbaeNetAdapter.track: 운송장 번호가 8자리 미만이거나 유효하지 않으면 호출 없이 UNKNOWN 반환`
13. `createTaekbaeNetAdapter.track: HTTP 500 오류 시 Mock 폴백 없이 UNKNOWN 상태 반환`
14. `createTaekbaeNetAdapter.track: 타임아웃 또는 네트워크 오류 시 UNKNOWN 상태 반환`
15. `createTaekbaeNetAdapter.track: JSON 파싱 오류 시 UNKNOWN 상태 반환`

## 3. verify 실행 결과 (끝 10줄)

```text
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7114
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Exit Code: 0
