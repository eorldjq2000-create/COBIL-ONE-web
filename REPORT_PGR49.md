# PGR49-BS1 포트원 v2 결제 서버 구현 보고서

## 1. §0 구현 전 실패 시험 실행 증적 (요약 3줄)

```
FAIL tests/pg/w4_bs1_payment.test.ts [ tests/pg/w4_bs1_payment.test.ts ]
Error: Cannot find package '@/app/api/v2/billing/payments/prepare/route' imported from A:/lanes/pgr49-bs1/tests/pg/w4_bs1_payment.test.ts
Test Files 1 failed (1)
```

## 2. 변경/생성 파일 목록 및 줄 수 (전 파일 200줄 이하 준수)

| 파일 경로 | 파일 성격 | 줄 수 | 줄 수 한도 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| `db/migrations/0048_payment_portone.sql` | 신규 마이그레이션 | 22줄 | 200줄 이하 | PASS |
| `src/server/outbound/hosts.ts` | 기존 허용호스트 수정 | 93줄 | 200줄 이하 | PASS |
| `src/server/billing/portone/client.ts` | 포트원 API 클라이언트 | 65줄 | 80줄 이하 | PASS |
| `src/server/billing/payments/schemas.ts` | 결제 스키마 및 상수 | 14줄 | 200줄 이하 | PASS |
| `src/server/billing/payments/prepare.ts` | 결제 준비 로직 | 100줄 | 120줄 이하 | PASS |
| `src/server/billing/payments/confirm.ts` | 결제 검증 및 대사 | 90줄 | 120줄 이하 | PASS |
| `src/server/billing/payments/effects.ts` | DB 전이 및 Outbox 효과 | 106줄 | 120줄 이하 | PASS |
| `src/app/api/v2/billing/payments/prepare/route.ts` | 라우트 (defineRoute) | 14줄 | 200줄 이하 | PASS |
| `src/app/api/v2/billing/payments/verify/route.ts` | 라우트 (defineRoute) | 13줄 | 200줄 이하 | PASS |
| `src/app/api/v2/billing/payments/webhook/route.ts` | 웹훅 라우트 | 70줄 | 90줄 이하 | PASS |
| `tests/pg/fixtures/bs1_payment_fixture.ts` | 테스트 픽스처 및 모의객체 | 174줄 | 200줄 이하 | PASS |
| `tests/pg/w4_bs1_payment.test.ts` | prepare & verify 단위 테스트 | 181줄 | 200줄 이하 | PASS |
| `tests/pg/w4_bs1_webhook.test.ts` | webhook 단위 테스트 | 141줄 | 200줄 이하 | PASS |
| `REPORT_PGR49.md` | 완료 보고서 | 본 문서 | 200줄 이하 | PASS |

## 3. verify 명령 실행 결과 (모든 단계 exit 0)

실행 명령:
`cmd.exe /c "npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_b_quote.test.ts tests/pg/sec_hardening.test.ts && npx vitest run src/server/outbound && node scripts/harness/line-guard.mjs && npm run lint"`

| 단계 | 명령 | 결과 | 상세 내역 |
| :--- | :--- | :--- | :--- |
| 1 | `npx tsc --noEmit -p .` | Exit 0 | 타입 오류 0건 |
| 2 | `npx vitest run -c vitest.pg.config.mts ...` | Exit 0 | 4개 파일 42개 테스트 전원 통과 |
| - | `tests/pg/w4_bs1_payment.test.ts` | PASS | 13 passed |
| - | `tests/pg/w4_bs1_webhook.test.ts` | PASS | 7 passed |
| - | `tests/pg/w4_b_quote.test.ts` | PASS | 7 passed |
| - | `tests/pg/sec_hardening.test.ts` | PASS | 15 passed |
| 3 | `npx vitest run src/server/outbound` | Exit 0 | 3개 파일 16개 테스트 전원 통과 |
| 4 | `node scripts/harness/line-guard.mjs` | Exit 0 | 200줄 초과 파일: 0 (기준선: 0) 통과 |
| 5 | `npm run lint` | Exit 0 | errors=0, warnings=220, max=220 통과 |

## 4. 보안 및 무결성 검증 요약

- **금액 출처 단일화**: 결제 금액은 클라이언트 입력을 신뢰하지 않고 서버의 `calculateQuote` 견적만을 사용.
- **상태 전이 가드**: `app.payment` 와 `app.subscription_invoice` 상태 변경 시 `status = 'PENDING'` / `'ISSUED'` 가드 및 rowCount 검증 적용.
- **원자적 부수효과**: 구독 활성화 및 outbox_event 발행이 단일 트랜잭션 내에서 원자적으로 체결.
- **웹훅 보안**: Svix 규격 서명 검증(`verifyPortOneWebhookSignature`) 통과 전 DB 및 포트원 접근 원천 차단.
- **비밀값 및 PII 보호**: 비밀키 및 헤더 원문, 개인정보의 로그/에러 유출 차단 및 공용 `safeFetch` 사용 준수.
