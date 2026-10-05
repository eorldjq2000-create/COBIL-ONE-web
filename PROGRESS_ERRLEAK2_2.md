# PROGRESS ERRLEAK2-2

## 1. 파일별 바꾼 곳 수 및 남긴 곳 (이유)

1. `src/app/api/auth/leave-company/route.ts`
   - 바꾼 곳: 1곳 (500 catch 응답 -> `apiError` 마스킹 적용)
   - 남긴 곳: 3곳 (`USER_NOT_FOUND` 404, `NO_COMPANY` 400, `MASTER_CANNOT_LEAVE` 400 비즈니스 에러 분기 문자열 비교)
2. `src/app/api/companies/join/route.ts`
   - 바꾼 곳: 1곳 (500 catch 응답 -> `apiError` 마스킹 적용)
   - 남긴 곳: 5곳 (`ALREADY_IN_COMPANY` 409, `INVALID_COMPANY` 404, `PERSONAL_PLAN` 400, `BLOCKED_COMPANY` 403, `LIMIT_EXCEEDED` 403 비즈니스 에러 분기 문자열 비교)
3. `src/app/api/cron/firestore-backup/route.ts`
   - 바꾼 곳: 1곳 (catch 500 응답 본문의 errorMsg 노출 제거 -> `apiError` 적용)
   - 남긴 곳: 2곳 (Google REST API 에러 파싱 및 SystemLogs 내부 로깅용)
4. `src/app/api/cron/production-snapshot/route.ts`
   - 바꾼 곳: 2곳 (결과 results 배열 내 err.message -> '생산 스냅샷 생성 실패' 마스킹, catch apiError fallbackMessage 보강)
   - 남긴 곳: 1곳 (내부 console.error 로깅)
5. `src/app/api/finance/journal-entries/route.ts`
   - 바꾼 곳: 1곳 (GET 500 catch apiError fallbackMessage 보강)
   - 남긴 곳: 3곳 (멱등성 우회 JSON 파싱 및 비교용 분기 유지, POST는 이미 apiError 사용)
6. `src/app/api/finance/journal/templates/route.ts`
   - 바꾼 곳: 3곳 (GET, POST, DELETE 각 500 catch 응답의 error.message 노출 -> `apiError` 적용)
   - 남긴 곳: 1곳 (`LIMIT_EXCEEDED` 400 비즈니스 에러 분기 유지)
7. `src/app/api/finance/statements/route.ts`
   - 바꾼 곳: 1곳 (GET 500 catch 응답 error.message 노출 -> `apiError` 적용)
   - 남긴 곳: 0곳
8. `src/app/api/hr/recruiting/route.ts`
   - 바꾼 곳: 1곳 (POST 500 catch -> `apiError` 적용)
   - 남긴 곳: 2곳 (`NOT_ENOUGH_COIN` 402 처리 분기 유지)
9. `src/app/api/inventory/stock-adjust/route.ts`
   - 바꾼 곳: 1곳 (POST 500 catch -> `apiError` 적용)
   - 남긴 곳: 4곳 (`NOT_FOUND` 404, `NEGATIVE_OVERRIDE_FORBIDDEN` 403, `REASON_REQUIRED` 400, `[음수 재고 방지 차단]` 400 의도적 비즈니스 검증 메시지 유지)
10. `src/app/api/portone/prepare-token-purchase/route.ts`
    - 바꾼 곳: 1곳 (POST 500 catch apiError fallbackMessage 보강)
    - 남긴 곳: 2곳 (`TOKEN_PRICING_UNAVAILABLE` 503 분기 및 400 검증 메시지 유지)
11. `src/app/api/portone/verify/route.ts`
    - 바꾼 곳: 0곳 (이미 apiError 적용 완료)
    - 남긴 곳: 1곳 (멱등성 'Already processed' 문자열 비교용)
12. `src/app/api/production/qc-judgment/route.ts`
    - 바꾼 곳: 1곳 (POST 500 catch errorMsg 노출 -> `apiError` 적용)
    - 남긴 곳: 2곳 (`DUPLICATE_TRANSACTION`/`ALREADY_JUDGED`/`ORDER_NOT_COMPLETED` 409 및 404 비즈니스 에러 유지)
13. `src/app/api/qms/inspections/[id]/concession/route.ts`
    - 바꾼 곳: 1곳 (POST 500 catch 한국어 fallbackMessage 보강)
    - 남긴 곳: 1곳 (4xx 비즈니스 검증 에러 유지)
14. `src/app/api/qms/lots/holds/route.ts`
    - 바꾼 곳: 2곳 (POST/GET 500 catch 한국어 fallbackMessage 보강)
    - 남긴 곳: 1곳 (400 수량/LOT 검증 분기 유지)
15. `src/app/api/qms/specs/route.ts`
    - 바꾼 곳: 3곳 (GET, POST, PATCH 500 catch 한국어 fallbackMessage 보강)
    - 남긴 곳: 1곳 (4xx 비즈니스/검증 에러 유지)
16. `src/app/api/scm/purchase-orders/approve/route.ts`
    - 바꾼 곳: 1곳 (POST 500 catch -> `apiError` 적용)
    - 남긴 곳: 1곳 (404/409/403 비즈니스 분기용 error.message 유지)
17. `src/app/api/settings/backups/route.ts`
    - 바꾼 곳: 3곳 (export 실패 시 500 응답 errorSummary 노출 -> `apiError` 적용, POST/GET 500 catch fallbackMessage 보강)
    - 남긴 곳: 2곳 (DB 업데이트용 error_summary 및 console.warn 로깅용)
18. `src/app/api/trade/collections/route.ts`
    - 바꾼 곳: 1곳 (POST 500 catch apiError fallbackMessage 보강)
    - 남긴 곳: 0곳 (AccountingMonthLockedError 409 유지)
19. `src/app/api/trade/purchase-orders/route.ts`
    - 바꾼 곳: 1곳 (POST 500 catch -> `apiError` 적용)
    - 남긴 곳: 2곳 (`Idempotency collision` 409 및 4xx 검증 상태 유지)
20. `src/app/api/trade/sales-orders/route.ts`
    - 바꾼 곳: 1곳 (POST 500 catch -> `apiError` 적용)
    - 남긴 곳: 2곳 (`CREDIT_LIMIT_EXCEEDED` 등 4xx 비즈니스 에러 및 `Idempotency collision` 409 유지)

## 2. 가드 매치 수

- 기준선(기존): 108건
- 현재 매치 수: 103건 (`node scripts/harness/error-leak-guard.mjs` 검증 통과)

## 3. verify 끝 10줄

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el2

 Test Files  2 passed (2)
      Tests  2 passed (2)
   Start at  06:08:43
   Duration  1.20s (transform 129ms, setup 0ms, import 1.79s, tests 27ms, environment 0ms)
```
