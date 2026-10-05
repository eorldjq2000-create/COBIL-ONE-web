# PROGRESS — ERRLEAK2-3

## 1. 파일별 바꾼 곳 수 및 남긴 곳(이유)

1. `src/app/api/auth/register-staff/route.ts`
   - 바꾼 곳: 1곳 (500 에러 응답을 `apiError(error, '직원 가입 처리 중 서버 오류가 발생했습니다.', 500)`로 교체)
   - 남긴 곳: 1곳 (`StaffInviteError` 4xx 비즈니스 검증 에러는 규칙 2에 따라 유지)

2. `src/app/api/companies/profile/route.ts`
   - 바꾼 곳: 2곳 (GET 및 PUT catch 블록에서 500 원문 노출 `err.message`를 각각 `apiError`로 교체)
   - 남긴 곳: 0곳

3. `src/app/api/cron/inventory-snapshot/route.ts`
   - 바꾼 곳: 1곳 (500 catch 응답의 `error.message` 노출을 `apiError(error, '재고 스냅샷 생성 중 서버 오류가 발생했습니다.', 500)`로 교체)
   - 남긴 곳: 1곳 (내부 results 배열에 담기는 에러는 HTTP 응답으로 나가지 않고 processedCount만 반환하므로 유지)

4. `src/app/api/cron/sales-snapshot/route.ts`
   - 바꾼 곳: 1곳 (루프 내 results 배열에 담겨 200 본문으로 나가는 `err.message`를 고정 한국어 문구 '매출 스냅샷 생성에 실패했습니다.'로 마스킹)
   - 남긴 곳: 1곳 (catch 블록은 이미 `apiError` 사용 중이므로 유지)

5. `src/app/api/finance/journal/extend/route.ts`
   - 바꾼 곳: 1곳 (500 응답을 `apiError(error, '전표 보관 연장 처리 중 서버 오류가 발생했습니다.', 500)`로 교체)
   - 남긴 곳: 1곳 (코인 부족 402 분기 조건문 `error.message === 'INSUFFICIENT_COINS'`는 응답 본문이 아니므로 유지)

6. `src/app/api/finance/journal/update/route.ts`
   - 바꾼 곳: 0곳 (이미 500 에러에 `apiError(error)` 사용 중)
   - 남긴 곳: 3곳 (409, 404 등 4xx 비즈니스 검증 메시지 반환부는 규칙 2에 따라 유지)

7. `src/app/api/finance/tax/route.ts`
   - 바꾼 곳: 0곳 (이미 500 에러에 `apiError(error)` 사용 중)
   - 남긴 곳: 2곳 (AccountingMonthLockedError/FormatError 4xx 에러는 규칙 2에 따라 유지)

8. `src/app/api/hr/staff-invites/import/route.ts`
   - 바꾼 곳: 1곳 (500 응답을 `apiError(error, '직원 초대 일괄 등록 중 서버 오류가 발생했습니다.', 500)`로 교체)
   - 남긴 곳: 1곳 (`StaffImportError` 4xx 검증 메시지는 규칙 2에 따라 유지)

9. `src/app/api/logistics/shipments/route.ts`
   - 바꾼 곳: 1곳 (POST catch에서 status >= 500인 경우 `error.message` 노출을 방지하고 `apiError` 연동)
   - 남긴 곳: 1곳 (4xx 상태 코드는 의도된 클라이언트 검증 메시지이므로 규칙 2에 따라 유지, GET은 이미 `apiError` 사용 중)

10. `src/app/api/portone/subscribe/route.ts`
    - 바꾼 곳: 0곳 (이미 500 에러에 `apiError` 사용 중)
    - 남긴 곳: 1곳 (`error?.message === 'Already processed'`는 멱등성 분기 조건문이므로 유지)

11. `src/app/api/portone/webhook/route.ts`
    - 바꾼 곳: 1곳 (500 응답을 `apiError(error, '웹훅 처리 중 서버 오류가 발생했습니다.', 500)`로 교체)
    - 남긴 곳: 2곳 ('Already processed' 200 분기 및 ActivationRejectedError 200 분기 조건문)

12. `src/app/api/production/return/route.ts`
    - 바꾼 곳: 1곳 (500 응답에서 `errorMsg` 노출하던 것을 `apiError(err, '자재 반납 처리 중 서버 오류가 발생했습니다.', 500)`로 교체)
    - 남긴 곳: 2곳 (VALIDATION_ERROR 400 및 NOT_FOUND 404 응답은 규칙 2에 따라 유지)

13. `src/app/api/qms/inspections/[id]/execute/route.ts`
    - 바꾼 곳: 0곳 (이미 500 에러에 `apiError(error, 'Server error')` 사용 중)
    - 남긴 곳: 1곳 (status < 500 4xx 응답은 규칙 2에 따라 유지)

14. `src/app/api/qms/lots/route.ts`
    - 바꾼 곳: 1곳 (500 응답에서 `error.message` 노출하던 것을 `apiError(error, '로트 목록 조회 중 서버 오류가 발생했습니다.', 500)`로 교체)
    - 남긴 곳: 0곳

15. `src/app/api/sales/price-list/_auth.ts`
    - 바꾼 곳: 0곳 (이미 500 에러에 `apiError(error)` 사용 중)
    - 남긴 곳: 2곳 (`PriceListServiceError`, `ClientPriceError` 4xx 에러 처리는 규칙 2에 따라 유지)

16. `src/app/api/scm/route.ts`
    - 바꾼 곳: 1곳 (rawStatus가 500 이상일 때 `err.message` 노출 차단, `apiError(error, 'SCM 발주 처리 중 서버 오류가 발생했습니다.', 500)` 적용)
    - 남긴 곳: 1곳 (rawStatus가 4xx인 경우만 msg 응답 허용하여 규칙 2 준수)

17. `src/app/api/summarize/route.ts`
    - 바꾼 곳: 0곳 (이미 500 에러에 `apiError(error)` 사용 중)
    - 남긴 곳: 1곳 (`console.error` 로깅은 응답이 아니므로 규칙 3에 따라 유지)

18. `src/app/api/trade/pipeline/route.ts`
    - 바꾼 곳: 0곳 (이미 500 에러에 `apiError(error, 'Internal Server Error')` 사용 중)
    - 남긴 곳: 1곳 (`error.message?.includes('Idempotency collision')` 409 분기 조건문)

19. `src/app/api/trade/quotations/[id]/convert-to-order/route.ts`
    - 바꾼 곳: 1곳 (error.status가 500 이상일 때 `error.message` 노출 차단, `error.status >= 400 && error.status < 500`만 4xx로 내보내고 나머지는 `apiError(error, '수주 전환 처리 중 서버 오류가 발생했습니다.', 500)` 호출)
    - 남긴 곳: 1곳 (4xx 검증 에러는 규칙 2에 따라 유지)

20. `src/app/api/warehouse/branch-transfer/route.ts`
    - 바꾼 곳: 0곳 (이미 500 에러에 `apiError(error)` 사용 중)
    - 남긴 곳: 2곳 (409 및 400 4xx 비즈니스 검증 에러는 규칙 2에 따라 유지)

## 2. 가드 매치 수
- 기존 기준선: 108건
- 수정 후 매치 수: 103건 (5건 감소, PASS: 기준선 이하)

## 3. verify 끝 10줄
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el3

 Test Files  2 passed (2)
      Tests  3 passed (3)
   Start at  06:10:26
   Duration  1.00s (transform 145ms, setup 0ms, import 1.56s, tests 24ms, environment 0ms)
```
