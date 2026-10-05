# PROGRESS: ERRLEAK2-1 500 응답 내부 오류 원문 숨김

## 1. 파일별 바꾼 곳 수 및 남긴 곳(이유)

1. `src/app/api/approval/approve/route.ts`
   - 바꾼 곳: 1곳 (line 144: fallback 500 응답을 `apiError(error, '결재 처리 중 서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', status)`로 교체)
   - 남긴 곳: 4xx 응답들 (409, 400, 403, 401 등 의도된 비즈니스 검증 에러 유지 - 규칙 2)

2. `src/app/api/auth/session/route.ts`
   - 바꾼 곳: 0곳
   - 남긴 곳: 콘솔 로그의 `error?.message` (규칙 3), 기존 500 응답은 이미 일반 메시지 반환 중이며 기존 errleak 테스트 인터페이스와 호환 유지

3. `src/app/api/companies/staff-modules/route.ts`
   - 바꾼 곳: 1곳 (line 166: 500 fallback 응답을 `apiError(error, '모듈 배정 저장에 실패했습니다.', 500)`로 교체)
   - 남긴 곳: `StaffModuleError` 4xx 응답 유지 (규칙 2)

4. `src/app/api/cron/outbox-relay/outboxFirestoreRelay.ts`
   - 바꾼 곳: 0곳
   - 남긴 곳: `bulkWriter.onWriteError` 내의 `console.error` 로그 (규칙 3, HTTP 응답 없음)

5. `src/app/api/external-apis/ocr/route.ts`
   - 바꾼 곳: 1곳 (line 42: 500 응답의 `err.message` 노출을 `apiError(err, 'OCR 처리 중 서버 오류가 발생했습니다.', 500)`로 교체)
   - 남긴 곳: 없음

6. `src/app/api/finance/journal/ocr-submit/route.ts`
   - 바꾼 곳: 1곳 (line 192: 500 fallback 응답을 `apiError(error, '서버 내부 오류가 발생했습니다.', 500)`로 교체)
   - 남긴 곳: 409/402 등 업무 분기용 에러 메시지 비교 및 S3 재시도 실패 throw 문 (규칙 2)

7. `src/app/api/finance/opening-balance/route.ts`
   - 바꾼 곳: 0곳
   - 남긴 곳: 이미 500에서 `apiError` 사용 중 (규칙 5), 4xx 검증 에러 유지 (규칙 2)

8. `src/app/api/hr/attendance/route.ts`
   - 바꾼 곳: 1곳 (line 46: 500 응답을 `apiError(error, '시스템 처리 중 오류가 발생했습니다. (Err-500)', 500)`로 교체)
   - 남긴 곳: Unauthorized 체크용 `error.message === 'Unauthorized'` (규칙 2)

9. `src/app/api/inventory/items/route.ts`
   - 바꾼 곳: 0곳
   - 남긴 곳: 500은 이미 고정 문구 반환 중, 4xx의 `error.message` 반환 유지 (규칙 2)

10. `src/app/api/portone/pay-with-credits/route.ts`
    - 바꾼 곳: 0곳
    - 남긴 곳: 이미 500에서 `apiError(error)` 사용 중 (규칙 5), 4xx 및 멱등성 에러 분기 유지 (규칙 2)

11. `src/app/api/portone/upgrade/calculate/route.ts`
    - 바꾼 곳: 0곳
    - 남긴 곳: 이미 500에서 `apiError(error)` 사용 중 (규칙 5), 400 분기 유지 (규칙 2)

12. `src/app/api/production/complete/route.ts`
    - 바꾼 곳: 0곳
    - 남긴 곳: 이미 500에서 `apiError(error)` 사용 중 (규칙 5), VALIDATION_ERROR 400 분기 유지 (규칙 2)

13. `src/app/api/qms/attachments/extend/route.ts`
    - 바꾼 곳: 1곳 (line 67: 500 응답을 `apiError(error, 'QMS 첨부파일 연장 처리 중 서버 오류가 발생했습니다.', 500)`로 교체)
    - 남긴 곳: 402 코인 부족 에러 분기 (규칙 2)

14. `src/app/api/qms/inspections/route.ts`
    - 바꾼 곳: 3곳 (GET, POST, PATCH 500 응답의 `msg` 노출을 각각 `apiError(..., 500)`로 교체)
    - 남긴 곳: 없음

15. `src/app/api/qms/ncrs/route.ts`
    - 바꾼 곳: 0곳
    - 남긴 곳: 이미 GET, POST, PATCH 모두 `apiError(error, 'Server error')` 사용 중 (규칙 5)

16. `src/app/api/sales/returns/route.ts`
    - 바꾼 곳: 0곳
    - 남긴 곳: 이미 POST, GET 모두 `apiError(error)` 사용 중 (규칙 5), 4xx 에러 분기 유지 (규칙 2)

17. `src/app/api/settings/audit-logs/subscribe/route.ts`
    - 바꾼 곳: 1곳 (line 87: 500 응답을 `apiError(error, '보안 감사 로그 구독 중 서버 오류가 발생했습니다.', 500)`로 교체)
    - 남긴 곳: 400 클라이언트 에러 분기 (규칙 2)

18. `src/app/api/sync/universal/route.ts`
    - 바꾼 곳: 0곳
    - 남긴 곳: 이미 500에서 `apiError(error, '동기화 처리 중 오류가 발생했습니다.')` 사용 중 (규칙 5)

19. `src/app/api/trade/production-orders/route.ts`
    - 바꾼 곳: 1곳 (line 41: 500 응답을 `apiError(error, '생산 오더 등록 중 서버 오류가 발생했습니다.', 500)`로 교체)
    - 남긴 곳: 409 멱등 충돌 분기 유지 (규칙 2)

20. `src/app/api/trade/quotations/route.ts`
    - 바꾼 곳: 0곳
    - 남긴 곳: 이미 GET, POST 모두 `apiError(error)` 사용 중 (규칙 5), 400 분기 유지 (규칙 2)

## 2. 에러 누출 가드 스크립트 실행 결과
- 실행 명령: `node scripts/harness/error-leak-guard.mjs`
- 결과:
  ```
  [Error Leak Guard] 에러 원문 노출 매치 건수: 104 (기준선: 108)
  [Error Leak Guard] PASS: 기준선을 104로 낮출 수 있습니다. (현재: 104 / 기존: 108)
  ```

## 3. verify 실행 끝 10줄
- 실행 명령: `cmd /c "npx tsc --noEmit -p . && npx vitest run src/app/api/approval/approve/route.errleak.test.ts src/app/api/companies/staff-modules/route.errleak.test.ts"`
- 종료 코드: exit 0
- 출력 끝 10줄:
  ```
   RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el1

   Test Files  2 passed (2)
        Tests  2 passed (2)
     Start at  06:08:49
     Duration  1.08s (transform 134ms, setup 0ms, import 1.66s, tests 24ms, environment 0ms)
  ```
