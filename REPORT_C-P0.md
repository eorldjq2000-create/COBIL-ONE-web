# REPORT: C-P0 공통 정책·엔터티 JSON 뷰

## 1. 작업 항목별 대비 표

| 번호 | 요구 항목 | 구현 내용 | 결과 |
|---|---|---|---|
| 0 | `src/lib/export/entityExport.ts` | `SENSITIVE_KEY_REGEX`에 `export` 키워드 부여하여 외부 재사용 지원 | 완료 |
| 1-1 | `INTEGRATION_DEFAULTS` & 범위 | §5 테이블 기준 초기값 및 범위(`public_api_max_keys`, `public_api_daily_requests`, `public_api_daily_reads`, `public_api_per_minute`, `public_api_max_key_days`, `webhook_max_endpoints`) 정의 | 완료 |
| 1-2 | `getIntegrationLimits(db)` | `system_config/global_apis` 60초 모듈 캐시 조회, 비정수 시 기본값, 범위 외 clamp, 읽기 실패 시 기본값 반환 및 미캐시 | 완료 |
| 1-3 | `isIntegrationEnabled(key, db)` | `System_Config/MasterAPIs.kill_switches[key] === true` 검증, 60초 캐시, 키/문서 부재 시 false, 예외 발생 시 false 반환 및 미캐시 | 완료 |
| 1-4 | `isPaidPlan(company, nowMs)` | `trialRule.ts`의 `toEpochMs` 재사용, ACTIVE(만료 없음/미래)/CANCELED(미래) 유료 판정, TRIAL/FREE/EXPIRED/DELETED/PURGED 차단, camelCase 및 다양한 날짜 포맷 인식 | 완료 |
| 1-5 | `resolveApiKeyLimits(limits, company)` | `company.public_api_limits` 기반 daily_requests/daily_reads 덮어쓰기 및 범위 검증 | 완료 |
| 1-6 | `resetIntegrationPolicyCache()` | 한도 및 킬스위치 모듈 인메모리 캐시 초기화 함수 제공 | 완료 |
| 2-1 | `PUBLIC_API_ENTITIES` & SCOPES | 5개 엔터티 as const 및 `read:<entity>` 스코프 정의 | 완료 |
| 2-2 | `toKstIso(v)` | Timestamp, Date, `{seconds,nanoseconds}`, `{_seconds}`, ISO 문자열, epoch ms를 KST `YYYY-MM-DDTHH:mm:ss+09:00`으로 변환, 파싱 실패 시 null | 완료 |
| 2-3 | `toApiObject(entity, id, data, listId?)` | `EXPORT_SPECS` 허용목록 필드 추출, `is_deleted === true` 시 null, 민감필드 배제, 숫자 유한성 검사, fallbackKey(biz_no 등) 적용, items(L1~abc, list_id, item_id), sales-orders(items 200개 상한, items_truncated, 허용 외 키 제거), journal-entries(lines 200개 상한, lines_truncated, 허용 외 키 제거) | 완료 |

## 2. 변형 입력 테스트 목록

### `src/lib/integrations/integrationPolicy.test.ts`
- `handles daily_reads '3000' -> 3000` (문자열 -> 기본값)
- `handles daily_reads 2.5 -> 3000` (소수 -> 기본값)
- `handles daily_reads -1 -> 500` (음수 -> 하한 500)
- `handles daily_reads 0 -> 500` (0 -> 하한 500)
- `handles daily_reads 1000000000 -> 1000000` (초과 -> 상한 1,000,000)
- `handles daily_reads undefined -> 3000` (누락 -> 기본값 3,000)
- `caches limits for 60s and refreshes after 61s` (60초 내 1회 호출, 61초 후 2회 호출)
- `returns defaults and does not cache on read error` (DB 읽기 실패 시 기본값 및 미캐시)
- `checks kill switch config null -> false` (문서 없음)
- `checks kill switch config {} -> false` (설정 없음)
- `checks kill switch config { kill_switches: {} } -> false` (kill_switches 비어있음)
- `checks kill switch config { kill_switches: { public_api: 'true' } } -> false` (문자열 'true' 차단)
- `checks kill switch config { kill_switches: { public_api: false } } -> false` (false 차단)
- `checks kill switch config { kill_switches: { public_api: true } } -> true` (true 허용)
- `returns false and does not cache on throw` (예외 throw 시 false 및 미캐시 재시도)
- `handles ACTIVE without expiry -> true`
- `handles ACTIVE with past expiry -> false, equal now -> false`
- `handles CANCELED with future expiry -> true, without expiry -> false`
- `handles non-paid states (TRIAL, FREE, EXPIRED, undefined)`
- `handles DELETED and PURGED statuses`
- `recognizes subscriptionEndDate camelCase and date variations`
- `overrides with integer in range`
- `ignores non-integers and clamps negative to min`
- `clamps upper bound`

### `src/lib/publicApi/entityView.test.ts`
- `exports entities and scopes`
- `converts Date instance to KST ISO (+09:00)`
- `converts ISO string to KST ISO (+09:00)`
- `converts epoch ms to KST ISO (+09:00)`
- `converts { seconds, nanoseconds } to KST ISO (+09:00)`
- `converts { _seconds, _nanoseconds } to KST ISO (+09:00)`
- `converts Firestore-like Timestamp to KST ISO (+09:00)`
- `returns null on invalid input`
- `throws on unknown entity`
- `returns null when document is deleted or invalid`
- `excludes sensitive fields from output`
- `uses fallbackKey biz_no for business_number in clients`
- `normalizes NaN/Infinity/objects to null and preserves booleans/numbers`
- `formats items entity with L1~abc id, list_id, and item_id`
- `truncates sales-orders items array at 200 and strips unallowed keys`
- `filters journal-entries lines to allowed keys and supports <= 200 items`

## 3. verify 실행 결과 (끝 14줄)

```
Test Files  3 passed (3)
     Tests  47 passed (47)
  Start at  11:30:50
  Duration  296ms (transform 84ms, setup 0ms, import 169ms, tests 24ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
