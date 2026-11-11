---
intent: "PGR55-SMB — 소형 묶음 3건. ① 포털 미수 잔액이 미확정(DRAFT) 전표를 더하지 않게 원장 명세와 같은 POSTED 조건을 건다 ② 권한 grant 가 없는 일반 직원도 본인 출퇴근을 할 수 있음을 PG 시험으로 고정한다 ③ 결제 화면 거짓 표시 3곳(종료일 키 불일치, 토큰 잔액 가짜 10000, 확인서 금액 0)을 고친다."
risk: low
attempt: 1
bundle: "후속 메모 _followups_1110.md 의 '포털 요약 잔액 불일치' 와 DU8 조사에서 나온 '일반 직원 본인 출퇴근 시험 부재' 두 소형 항목과 B-U3/B-U6 조사에서 나온 결제 화면 소형 보정 3곳을 한 계약으로 묶음(사장님 규칙: 소형 단독 계약 금지)."
owns:
  - src/server/portal/w4/summary.ts
  - tests/pg/pgr55_portal_summary_posted.test.ts
  - tests/pg/pgr55_self_attendance_noperm.test.ts
  - src/app/[lang]/settings/billing/components/useBillingPricing.ts
  - src/app/[lang]/settings/billing/components/BillingOverview.tsx
  - src/components/billing/PaymentConfirmationDoc.tsx
  - src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx
  - REPORT_PGR55-SMB.md
owns_source: "기존 파일 4개 수정(src/server/portal/w4/summary.ts 하위 쿼리, src/app/[lang]/settings/billing/components/useBillingPricing.ts 키 이름 2곳, src/app/[lang]/settings/billing/components/BillingOverview.tsx 토큰 표시 1곳, src/components/billing/PaymentConfirmationDoc.tsx 금액 1줄), 새 파일 4개(PG 시험 2개, UI 시험 1개, 보고서)."
tests_checked: "summary.ts 를 부르는 라우트는 src/app/api/v2/portal/summary/route.ts 하나다. 그 시험 tests/pg/pgr50_portal_bundle.test.ts(:174-177 receivable_balance 130000, 넣는 행은 전부 jeStatus POSTED 라 값이 바뀌지 않는다), tests/pg/pgr47_portal_ledger_statement.test.ts, tests/pg/pgr48_portal_ledger_boundary.test.ts, 본인 출퇴근 시험 tests/pg/pgr50_self_attendance_state.test.ts 를 verify 에 넣었고 수정하지 않는다. 결제 화면 3파일은 UI 시험 src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx(BillingOverview, serviceCredits 0·50000 과 11일 남음 단언)와 w4_refund.ui.test.tsx(BillingHistoryContent)가 보며 verify 에 넣었고 수정하지 않는다. useBillingPricing 을 import 하는 곳은 BillingPageContent.tsx:14, src/app/[lang]/billing/components/BillingSettingsContent.tsx:12 이고 반환 형식은 바뀌지 않는다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr55_portal_summary_posted.test.ts tests/pg/pgr55_self_attendance_noperm.test.ts tests/pg/pgr50_portal_bundle.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts tests/pg/pgr48_portal_ledger_boundary.test.ts tests/pg/pgr50_self_attendance_state.test.ts && npx vitest run -c vitest.ui.config.mts "src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx" "src/app/[lang]/settings/billing/__tests__/w4_subscription.ui.test.tsx" "src/app/[lang]/settings/billing/__tests__/w4_refund.ui.test.tsx" && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
open:
  - none
---
# PGR55-SMB 포털 미수 잔액 POSTED 조건 + 일반 직원 본인 출퇴근 시험

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 포털 요약 `src/server/portal/w4/summary.ts:33-46` receivable_balance 하위 쿼리: `app.open_item oi` + 배분 합계 LEFT JOIN, 조건 company_id·party_id·`ledger_side='AR'`·`status IN ('OPEN','PARTIALLY_SETTLED')`·`original_amount_krw > 0`. **journal_entry 조인이 없어 DRAFT 전표의 미결도 더한다.**
- 원장 명세 `src/server/portal/w4/ledger.ts:68`: `JOIN app.journal_line jl ON jl.id = oi.journal_line_id JOIN app.journal_entry je ON je.id = jl.journal_entry_id ... AND je.status = 'POSTED'`.
- `app.journal_entry.status` CHECK 값은 'DRAFT','POSTED'(`0001_init.sql:1511`).
- 원장 행 넣기 본보기: `tests/pg/pgr50_portal_bundle.test.ts:18-56` insertLedgerItem(journal_entry → journal_line → open_item, jeStatus 'POSTED'|'DRAFT'), 셋업 `:58-` (initTestDb, setPool, 포털 세션 토큰 tokenSum), 요약 호출 `:174` `getSummary(makeReq({method:'GET', url:'/api/v2/portal/summary', token}))`.
- 본인 출퇴근 라우트 `src/app/api/v2/hr/me/attendance/route.ts:9-25`는 defineRoute 에 action·resourceType 이 없다 → `src/server/http/defineRoute.ts:93-102` 의 grant 검사를 타지 않는다. 핸들러 `src/server/hr/w4/selfAttendance.ts:68-88`.
- 시험 본보기 `tests/pg/pgr50_self_attendance_state.test.ts:1-40`(createAttendanceEnv, app.employee INSERT 에 member_id, hrRequest). grant 없는 회원은 `env.seed.memberNoPermId`, 토큰 `env.deniedToken`(`tests/pg/fixtures/pgr5_attendance_fixture.ts:37`), hrRequest 옵션 `{token}`(`tests/pg/fixtures/w4_h_env.ts:12-20`).

## §0 할 일 1번: 실패하는 시험부터 쓴다
두 시험 파일을 먼저 쓴다. P1 이 §1 구현 전에 실패하는지 확인한다(A1·A2 는 구현 없이 통과가 정상이다 — 고정용 시험). 각 파일 200줄 이하.

**tests/pg/pgr55_portal_summary_posted.test.ts** — 셋업은 pgr50_portal_bundle.test.ts 방식(그 파일의 insertLedgerItem 을 이 파일 안에 그대로 옮겨 쓴다. 픽스처 파일은 고치지 마라).

| 이름 | 준비(새 거래처 1곳) | 단언 |
|---|---|---|
| P1 DRAFT 제외 | AR POSTED 100000 1건 + AR DRAFT 50000 1건 | summary receivable_balance === 100000 |
| P2 명세와 일치 | P1 과 같은 거래처, GET /api/v2/portal/ledger 명세(to=오늘) | 명세 마지막 entries[].balance(또는 entries 가 비면 opening_balance) === summary receivable_balance |
| P3 VOID 제외 유지 | AR POSTED 30000 oiStatus 'VOID' 추가 | receivable_balance 여전히 100000 |
| P4 AP 제외 유지 | AP POSTED 70000 추가 | receivable_balance 여전히 100000 |

**tests/pg/pgr55_self_attendance_noperm.test.ts**

| 이름 | 준비 | 단언 |
|---|---|---|
| A1 일반 직원 출근 | app.employee 에 member_id = env.seed.memberNoPermId 행. `hrRequest(env,'hr/me/attendance',{event_type:'CLOCK_IN'},{token: env.deniedToken})` | 201. attendance_event 1행, employee_id = 그 직원, source 'MOBILE' |
| A2 일반 직원 오늘 조회 | A1 뒤 GET 같은 경로, token deniedToken | 200, events.length === 1, events[0].event_type 'CLOCK_IN' |
| A3 직원 행 없음 | member_id 행이 없는 회원(같은 회사 memberA 직원 행을 넣지 않은 상태에서 env.token 사용) | 404 `EMPLOYEE_NOT_FOUND`, 이벤트 0행 |

A1·A2 가 403 이면 **구현을 바꾸지 말고** 실패 그대로 두고 보고서에 응답 본문과 함께 적고 멈춘다.

## §1 `src/server/portal/w4/summary.ts` 수정
receivable_balance 하위 쿼리(`:33-46`)만 바꾼다:
- `FROM app.open_item oi` 바로 뒤에 `JOIN app.journal_line jl ON jl.id = oi.journal_line_id JOIN app.journal_entry je ON je.id = jl.journal_entry_id` 를 넣는다(배분 LEFT JOIN 은 그대로).
- WHERE 에 `AND je.status = 'POSTED'` 를 추가한다.
- 그 밖의 줄(in_progress_orders, shipments_this_month, 반환부)은 바꾸지 않는다.


## §1-B 결제 화면 소형 보정 3곳 (B-U3/B-U6 조사로 확정)
- `src/app/[lang]/settings/billing/components/useBillingPricing.ts:28` 과 `:41` 의 `serverRights?.subscription?.ends_on` 을 `serverRights?.subscription?.endsOn` 으로 바꾼다. 이유: v2 rights 응답 구독 객체 키는 camelCase `endsOn`(src/lib/v2/profile.ts:16-24, src/server/billing/rights.ts:35-44)이라 지금은 항상 undefined 다. 그 밖의 줄(:25 serviceCredits, :74 ACTIVE 조건, 기본값 14)은 바꾸지 않는다.
- `src/app/[lang]/settings/billing/components/BillingOverview.tsx:20` 의 토큰 표시식(`appUser?.ai_token_balance ?? 10000` 을 숫자 형식으로 찍는 부분)을, 값이 숫자면 지금과 같은 숫자 천 단위 형식으로, null·undefined 면 `'—'` 를 보이게 바꾼다. 10000 같은 지어낸 기본값을 쓰지 마라. ai_token_balance 는 v2 me 의 aiTokenBalance 에서 온다(src/contexts/auth/fromMeProfile.ts:38).
- `src/components/billing/PaymentConfirmationDoc.tsx:29` 의 `Number(payment.amount || 0)` 을 `Number(payment.amount_krw ?? payment.amount ?? 0)` 으로 바꾼다. 이유: v2 payments 자원 열은 amount_krw 다(src/server/resources/domains/subscription_ai_portal_pay.ts:22-25). 다른 줄은 바꾸지 않는다.

**UI 시험 `src/app/[lang]/settings/billing/__tests__/pgr55_billing_honest.ui.test.tsx`** — 본보기는 같은 폴더 w4_subscription.ui.test.tsx(LanguageContext vi.mock, setAuthProviderForTest). 200줄 이하.

| 이름 | 준비 | 단언 |
|---|---|---|
| U1 토큰 없음 | BillingOverview, appUser.ai_token_balance undefined | '10,000' 텍스트 없음, '—' 표시 |
| U2 토큰 있음 | ai_token_balance 2500 | '2,500 Tokens' 표시 |
| U3 확인서 금액 | PaymentConfirmationDoc payment={{id:'p1', amount_krw:110000, paid_at:'2026-11-01T00:00:00Z', status:'PAID'}} | '최종 결제 금액' 옆 금액이 110,000 으로 표시(0 아님) |
| U4 종료일 키 | useBillingPricing 를 renderHook 으로, v2Fetch 목이 `{subscription:{endsOn: 오늘+5일 YYYY-MM-DD}}` 를 돌려주고 appUser.subscription_end_date 없음 | trialDaysLeft 가 5 또는 6(경계 허용) |

## §2 보고서
`REPORT_PGR55-SMB.md`: 바뀐 파일과 줄 수, verify 단계별 결과, 시험 이름별 PASS 목록, 남은 막음 표(없으면 '없음').

## §3 금지 (파일:줄)
- `src/server/portal/w4/ledger.ts` 를 고치지 마라. 요약을 명세에 맞춘다.
- 결제 화면 3파일에서 위에 적은 줄 말고는 바꾸지 마라. BillingOverview 의 인원 산식(:22)과 크레딧 표시는 그대로 둔다.
- `src/server/http/defineRoute.ts`, `src/server/hr/w4/selfAttendance.ts`, `src/app/api/v2/hr/me/attendance/route.ts` 를 고치지 마라.
- `tests/pg/fixtures/*` 와 기존 시험 파일(pgr50_portal_bundle 등)을 고치지 마라. 단언을 지우거나 완화하지 마라(toBe→toBeDefined, skip 포함).
- push, 배포, 커밋을 하지 마라. 커밋은 클로드가 검수한 뒤 한다.
