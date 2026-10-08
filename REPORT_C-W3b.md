# REPORT C-W3b: 연결 테스트와 실패 보관함 재전송(단건·일괄)

## 1. 수정 및 생성 파일 목록 (owns 대조)

| 파일 경로 | 작업 구분 | owns 일치 여부 | 줄 수 (< 200) |
|---|---|---|---|
| `src/lib/webhooks/webhookResend.ts` | 신규 생성 | 일치 | 152줄 |
| `src/lib/webhooks/webhookResend.test.ts` | 신규 생성 | 일치 | 146줄 |
| `src/app/api/settings/webhooks/[id]/test/route.ts` | 신규 생성 | 일치 | 64줄 |
| `src/app/api/settings/webhooks/[id]/test/route.test.ts` | 신규 생성 | 일치 | 121줄 |
| `src/app/api/settings/webhooks/[id]/resend-failed/route.ts` | 신규 생성 | 일치 | 64줄 |
| `src/app/api/settings/webhooks/[id]/resend-failed/route.test.ts` | 신규 생성 | 일치 | 117줄 |
| `src/app/api/settings/webhooks/deliveries/[deliveryId]/resend/route.ts` | 신규 생성 | 일치 | 64줄 |
| `src/app/api/settings/webhooks/deliveries/[deliveryId]/resend/route.test.ts` | 신규 생성 | 일치 | 130줄 |
| `REPORT_C-W3b.md` | 신규 생성 | 일치 | 본 리포트 |

## 2. 작업 번호별 대비 표

| 요구사항 번호 | 설계 발췌 항목 | 구현 내용 | 결과 |
|---|---|---|---|
| §2.6 / 1 | 연결 테스트 전송 | `POST /api/settings/webhooks/[id]/test` 동기 전송, 이력 저장 0건, 레이트리밋 10회/10분 | 완료 |
| §2.6 / 2 | 수동 단건 재전송 | `POST /api/settings/webhooks/deliveries/[deliveryId]/resend` deliveryId 정규식 검증, 성공 시 DELIVERED, 실패 시 RETRY/DEAD | 완료 |
| §2.6 / 3 | 수동 일괄 재전송 | `POST /api/settings/webhooks/[id]/resend-failed` `where('status','in',['RETRY','DEAD'])`, 메모리 epId 필터, 최신 20건 예산 20초, 첫 실패 즉시 중단 | 완료 |
| §2.8 / 1 | 관리 API 공통 조건 | `verifyUser`, 대표 권한(`role==='master' || rank==='대표'`), 출처 검사(`isAllowedOrigin`), 모르는 키 400 차단, `Cache-Control: no-store` | 완료 |
| §2.8 / 2 | 킬스위치 및 비활성 처리 | 킬스위치 off 시 503 `WEBHOOKS_DISABLED`, 엔드포인트 DISABLED 시 409 `ENDPOINT_DISABLED` | 완료 |

## 3. 변형 입력 테스트 목록

- **테스트 전송 (`src/app/api/settings/webhooks/[id]/test/route.test.ts` & `webhookResend.test.ts`)**
  - `returns test results: 200 success, 500 error, SSRF_BLOCKED with 0 writes`
  - `testWebhookEndpoint: 200, 500, SSRF and switch off with 0 writes`
  - `returns 429 when rate limit exceeded with 0 writes`
  - `handles 503 kill switch, 404 not found, 409 disabled with 0 writes`
  - `blocks non-representative with 403 and 0 writes`
  - `blocks disallowed origin with 403 and 0 writes`
  - `returns 400 on invalid endpoint ID or unknown body keys with 0 writes`

- **단건 재전송 (`src/app/api/settings/webhooks/deliveries/[deliveryId]/resend/route.test.ts` & `webhookResend.test.ts`)**
  - `validateDeliveryId checks format strictly`
  - `resendSingleDelivery: handles success, retry and dead with health update`
  - `resendSingleDelivery: 0 writes on foreign company or disabled endpoint`
  - `returns resend result: 200 with delivery details`
  - `returns 429 when rate limit exceeded with 0 writes`
  - `handles 503 kill switch, 404 not found, 409 disabled with 0 writes`
  - `returns 400 on invalid delivery ID or unknown body keys with 0 writes`

- **일괄 재전송 (`src/app/api/settings/webhooks/[id]/resend-failed/route.test.ts` & `webhookResend.test.ts`)**
  - `resendFailedBatch: stops on first failure, ignores other endpoints, max 20`
  - `returns batch resend stats on success: 200 with sent, delivered, failed, skipped`
  - `returns 429 when rate limit exceeded with 0 writes`
  - `handles 503 kill switch, 404 not found, 409 disabled with 0 writes`
  - `returns 400 on invalid endpoint ID or unknown body keys with 0 writes`

## 4. verify 명령 및 실행 결과

명령어:
```bash
cmd /c "npx vitest run src/lib/webhooks/webhookResend.test.ts src/app/api/settings/webhooks && npx tsc --noEmit -p tsconfig.strict.json && npx eslint src/lib/webhooks/webhookResend.ts src/lib/webhooks/webhookResend.test.ts src/app/api/settings/webhooks/[id]/test/route.ts src/app/api/settings/webhooks/[id]/test/route.test.ts src/app/api/settings/webhooks/[id]/resend-failed/route.ts src/app/api/settings/webhooks/[id]/resend-failed/route.test.ts src/app/api/settings/webhooks/deliveries/[deliveryId]/resend/route.ts src/app/api/settings/webhooks/deliveries/[deliveryId]/resend/route.test.ts --max-warnings=0 && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs"
```

실행 결과 (exit code: 0):
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-wcw3b

 Test Files  6 passed (6)
      Tests  35 passed (35)
   Start at  16:38:44
   Duration  1.67s (transform 326ms, setup 0ms, import 7.38s, tests 87ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```

## 5. 미처리 항목 및 범위 밖 발견 사항
- 미처리 항목: 없음 (계약 원문 및 PLAN.md 전체 요구사항 100% 충족)
- 범위 밖 발견 사항: 없음
