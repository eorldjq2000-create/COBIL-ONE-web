# REPORT_C-A1: API 키 토큰·인증 코어 구현 보고서

## 1. 작업 번호별 대비 표

| 작업 번호 | 항목 | 계약 요구사항 | 구현 파일 및 함수 | 상태 |
|---|---|---|---|---|
| 1 | API 키 토큰 코어 | `API_KEY_RE`, `generateApiKey()`, `parseApiKey()`, `hashApiKey()`, `hashesEqual()` | `src/lib/publicApi/apiKeyToken.ts` | 완료 (PASS) |
| 2 | 공통 API 에러 및 응답 | `API_ERROR_CODES` (§3.7 16종 상태/메시지), `apiErrorResponse()` (`Cache-Control: no-store`) | `src/lib/publicApi/apiErrors.ts` | 완료 (PASS) |
| 3 | API 키 인증 및 사용량 스케줄링 | `verifyApiKey()` (§3.2 순서 3~11 검증), `scheduleApiKeyUsage()` (`after()` 등록 및 fallback await) | `src/lib/publicApi/apiKeyAuth.ts` | 완료 (PASS) |
| 4 | 테스트 스위트 (토큰) | 토큰 형식, 파싱, 해싱, timingSafeEqual 검증 | `src/lib/publicApi/apiKeyToken.test.ts` (5 tests) | 완료 (PASS) |
| 5 | 테스트 스위트 (거절) | §3.2 거절 경로 전수 검사 및 Firestore 쓰기 0회 단언 | `src/lib/publicApi/apiKeyAuth.reject.test.ts` (26 tests) | 완료 (PASS) |
| 6 | 테스트 스위트 (성공/사용량) | 성공 검증 ctx, 날짜 변경 리셋, 모듈 매칭, increment/set 스케줄링 | `src/lib/publicApi/apiKeyAuth.test.ts` (6 tests) | 완료 (PASS) |

## 2. 변형 입력 테스트 목록

- `kill switch disabled -> 503, key get 0, writes 0, no token in error`
- `format: no header -> 401, key get 0, writes 0`
- `format: empty Bearer -> 401, key get 0, writes 0`
- `format: Basic auth -> 401, key get 0, writes 0`
- `format: JWT dots -> 401, key get 0, writes 0`
- `format: len 15 -> 401, key get 0, writes 0`
- `format: len 17 -> 401, key get 0, writes 0`
- `format: upper hex -> 401, key get 0, writes 0`
- `format: secret 42 -> 401, key get 0, writes 0`
- `format: secret 44 -> 401, key get 0, writes 0`
- `format: trailing space -> 401, key get 0, writes 0`
- `format: trailing newline -> 401, key get 0, writes 0`
- `format: query only -> 401, key get 0, writes 0`
- `rate limits -> 429 RATE_LIMITED, Retry-After, key get 0, writes 0`
- `key doc missing/hash mismatch/revoked/expired -> 401, writes 0`
- `insufficient scope -> 403 INSUFFICIENT_SCOPE, writes 0`
- `company plan (no doc) -> 403 PLAN_REQUIRED, writes 0`
- `company plan (TRIAL) -> 403 PLAN_REQUIRED, writes 0`
- `company plan (FREE) -> 403 PLAN_REQUIRED, writes 0`
- `company plan (EXPIRED) -> 403 PLAN_REQUIRED, writes 0`
- `company plan (ACTIVE past) -> 403 PLAN_REQUIRED, writes 0`
- `company plan (CANCELED past) -> 403 PLAN_REQUIRED, writes 0`
- `company plan (DELETED) -> 403 PLAN_REQUIRED, writes 0`
- `ACTIVE without finance module / journal-entries -> 403, writes 0`
- `quota exceeded -> 429 DAILY_QUOTA_EXCEEDED, 1 <= Retry-After <= 86400, writes 0`
- `Firestore UNAVAILABLE -> 503 SERVICE_UNAVAILABLE, writes 0`

## 3. verify 실행 결과 (끝 10줄)

```
Test Files  4 passed (4)
     Tests  53 passed (53)
  Start at  11:49:29
  Duration  762ms (transform 199ms, setup 0ms, import 1.21s, tests 36ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
