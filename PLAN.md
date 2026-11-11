---
intent: "PGR59-FIN — 재무 훅 3개가 /api/v2 를 인증 없는 맨 fetch 로 불러 운영에서는 항상 401 이 나고, 그때마다 옛 Firestore 경로로 조용히 넘어간다. v2Fetch 로 바꿔 진짜 v2 를 쓰게 하고, 월 마감 잠금 쓰기 v2 라우트(app.module_closing_lock, 이미 회계 전표 검사가 읽는 표)를 만들어 월 마감 훅도 v2 로 옮긴다."
risk: high
attempt: 1
owns:
  - src/hooks/finance/useClientLedger.ts
  - src/hooks/finance/useLedgerAllocations.ts
  - src/hooks/finance/useMonthLock.ts
  - src/hooks/__tests__/fu2OpenItemAging.test.ts
  - src/hooks/v2/pgr59FinanceHooks.test.ts
  - src/server/finance/w4/monthLock.ts
  - src/app/api/v2/finance/month-locks/route.ts
  - tests/pg/pgr59_month_lock.test.ts
  - REPORT_PGR59-FIN.md
owns_source: "기존 파일 수정 4개(훅 3개의 fetch 를 v2Fetch 로, 기존 훅 시험 1개는 전송 목만 v2Fetch 목으로 교체), 새 파일 5개(월 마감 서버 함수, 라우트, PG 시험, 훅 시험, 보고서)."
tests_checked: "useClientLedger·useLedgerAllocations 는 src/components/finance/ledger/LedgerTab.tsx:5-6, src/components/finance/ledger/LedgerAgingTable.tsx:6 이 쓰고, useMonthLock 은 src/app/[lang]/finance/journal-entries/components/MonthLockModal.tsx:8 이 쓴다(반환 형태 불변이라 수정 안 함). 훅 시험은 src/hooks/__tests__/fu2OpenItemAging.test.ts 하나(전역 fetch 목 + @/lib/v2/auth 의 getAccessToken 목이라 v2Fetch 로 바꾸면 깨진다 → 전송 목만 교체, owns 포함). module_closing_lock 을 읽는 서버(src/server/finance/w4/period.ts:24-28, src/server/engines/openitem/period.ts:22, src/server/engines/budget/loadBudget.ts:121)는 수정하지 않는다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr59_month_lock.test.ts && npx vitest run -c vitest.ui.config.mts src/hooks/v2/pgr59FinanceHooks.test.ts && npx vitest run src/hooks/__tests__/fu2OpenItemAging.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---
# PGR59-FIN 재무 훅 v2Fetch 전환 + 월 마감 잠금 v2 라우트

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/lib/v2/client.ts:47-112` v2Fetch: Bearer 토큰을 붙이고(`:65`), `companyId` 옵션을 `x-company-id` 로(`:66`), 쓰기 메서드에 Idempotency-Key 가 없으면 만든다(`:25-31`, 이미 있으면 그대로), 실패면 V2Error 를 던지고 성공이면 JSON 을 돌려준다. 호출 본보기 `src/hooks/approval/useMobileApproval.ts:60` `v2Fetch(path, { companyId: companyCode, branchId: branch })`.
- `src/hooks/finance/useClientLedger.ts`: `:31` 맨 fetch 로 `/api/v2/engines/openitem/balances?ledger_side=` → 실패 시 `:41-47` 옛 `/api/finance/ledger` 로 넘어감. `:98` 맨 fetch `/api/v2/r/parties?limit=100` → 실패 시 `:109-115` 옛 `/api/finance/counterparties`. `:163-172` 맨 fetch POST `/api/v2/r/parties` → 실패 시 `:174-182` 옛 POST. 상세 `:58`, 더보기 `:80`, 수기 등록(`:145-152`)은 v2 서버가 없어 이번에 손대지 않는다. balances 응답 행은 `party_id, account_id, balance_krw`(문자열)뿐이고 이름이 없다(`src/server/engines/openitem/report.ts:43-94`). parties 행은 `id, party_code, legal_name, trade_name, tax_number`(`src/server/resources/domains/master.ts:40`).
- `src/hooks/finance/useLedgerAllocations.ts`: `:63-69` 맨 fetch POST `/api/v2/engines/openitem/run`(헤더 `:50-56` 에 Idempotency-Key·x-company-id), `:115-117` 맨 fetch GET `/api/v2/engines/openitem/aging`. 제안 `:26`, 해제 `:88` 은 v2 서버가 없어 이번에 손대지 않는다.
- `src/hooks/finance/useMonthLock.ts`: `:37` GET `/api/finance/settings/month-lock?month=`, `:63-67` POST 같은 경로 `{month, locked}`(옛 Firestore). 화면 `MonthLockModal.tsx` 는 `month, lockStatus.locked, lockStatus.locked_at, loading, error, setMonthLock` 만 읽는다.
- 표 `app.module_closing_lock`(`db/migrations/0001_init.sql:1437-1446`): module_type CHECK ('SALES','PURCHASE','INVENTORY','PAYROLL','ACCOUNTING'), lock_year_month date, is_locked bool, locked_at, locked_by uuid, unique(company_id, module_type, lock_year_month), 공통 열 branch_id·updated_by·cancelled_at(`:124-138`). 회계 전표 검사 `src/server/finance/w4/period.ts:24-28` 이 `module_type='ACCOUNTING' AND is_locked AND lock_year_month=date_trunc('month', 날짜)` 로 읽는다 → 이 행을 쓰면 그 달 전표가 PERIOD_CLOSED 로 막힌다.
- 범용 자원 `module-closing-locks` 는 readOnly(`src/server/resources/domains/quality_finance_accounts.ts:75-85`) → 쓰기 경로가 없다.
- 재무 라우트 본보기 `src/app/api/v2/finance/periods/route.ts:1-6`(financeRoute, action, resourceType, schema, requireMfa, successStatus 200). PG 시험 도우미 `tests/pg/fixtures/pgr3_0_fixture.ts`: initTestDb, makeReq({method,url,token,companyId,body,search}), createTestToken(authUserId, { aal: 'aal2' }), env.seed.memberAId/userAId/companyAId, 읽기전용 회원 env.readOnlyUserAuthId(party read 만, `:113-130`).
- 훅 시험 본보기 `src/app/[lang]/production/qc/__tests__/mrpResponse.ui.test.tsx:8-12`(vi.hoisted v2Fetch 목, AuthContext 목). `vitest.ui.config.mts:13` 이 `src/hooks/v2/**/*.test.ts` 를 jsdom 으로 잡는다.

## §0 할 일 1번: 실패하는 시험부터
두 시험 파일을 먼저 쓰고 §1 전에 실패하는지 확인한다(각 200줄 이하).

**tests/pg/pgr59_month_lock.test.ts** — beforeAll 에서 관리자 연결로 memberA 에 permission_grant 2행('read','module_closing_lock')·('approve','module_closing_lock') COMPANY 범위를 넣는다(본보기 `pgr3_0_fixture.ts:104-109` INSERT 문).

| 이름 | 요청 | 단언 |
|---|---|---|
| M1 없음 | memberA aal2 GET /api/v2/finance/month-locks?month=2026-10 | 200, body `{ month: '2026-10', locked: false, locked_at: null, locked_by: null }` |
| M2 잠금 | memberA aal2 POST {month:'2026-10', locked:true} | 200, body.locked true; DB 에 company A·'ACCOUNTING'·lock_year_month '2026-10-01'·is_locked true·locked_by = memberAId 인 행 1개 |
| M3 해제 | 같은 POST locked:false(새 키) | body.locked false; 그 행 is_locked false, 행 수 1 그대로, updated_by = memberAId |
| M4 다시 잠금 | locked:true | 행 수 1, is_locked true, locked_at 이 M2 값보다 크거나 같음 |
| M5 권한 없음 | 읽기전용 aal2 POST locked:true | 403 FORBIDDEN; 행 상태 변화 없음 |
| M6 MFA | memberA aal1 POST | 403 MFA_REQUIRED |
| M7 형식 | POST month '2026-13' 과 '2026-1' | 둘 다 400 VALIDATION_ERROR |

**src/hooks/v2/pgr59FinanceHooks.test.ts** — `// @vitest-environment jsdom` 불필요(ui 설정이 jsdom). v2Fetch 를 vi.hoisted 목으로, AuthContext 를 `{ appUser: { company_code: 'COMP-A' } }` 로, 전역 fetch 를 호출되면 throw 하는 vi.fn 으로 둔다. renderHook(@testing-library/react).

| 이름 | 단언 |
|---|---|
| H1 요약 v2 | useClientLedger 의 요약 로드에서 v2Fetch 가 `'/api/v2/engines/openitem/balances?ledger_side=AR'` 와 `expect.objectContaining({ companyId: 'COMP-A' })` 로 불림; parties 목이 `{ rows: [{ id: 'p1', legal_name: '가나상사' }] }`, balances 목이 `{ rows: [{ party_id: 'p1', balance_krw: '50000' }] }` 일 때 summaries[0] 이 `{ client_id: 'p1', name: '가나상사', net_balance: 50000 }` 를 포함; 전역 fetch 0회 |
| H2 요약 실패 | balances 목이 reject → summaries 빈 배열, 전역 fetch 0회(옛 경로로 넘어가지 않음) |
| H3 거래처 등록 | addCounterparty({client_name:'다라'}) → v2Fetch `'/api/v2/r/parties'`, method 'POST', body 의 legal_name '다라'; v2Fetch reject 시 addCounterparty 가 reject, 전역 fetch 0회 |
| H4 월 마감 조회 | useMonthLock('2026-10') 조회 → v2Fetch `'/api/v2/finance/month-locks?month=2026-10'`; 목 `{month:'2026-10', locked:true, locked_at:'2026-11-01T00:00:00Z', locked_by:'m1'}` 이면 lockStatus.locked true |
| H5 월 마감 변경 | setMonthLock('2026-10', false) → v2Fetch 같은 경로 method 'POST', body JSON `{month:'2026-10', locked:false}` |
| H6 반제 실행 | useLedgerAllocations 의 applyAllocations([{debit_journal_line_id:'d1', credit_journal_line_id:'c1', amount:50000}]) → v2Fetch `'/api/v2/engines/openitem/run'`, headers 에 Idempotency-Key 있음, body.allocations[0].amount_krw === '50000' |
| H7 연령 | fetchAging 이 v2Fetch `'/api/v2/engines/openitem/aging?ledger_side=AR'` 로 시작하는 경로로 불림 |

## §1 구현
1. 새 파일 `src/server/finance/w4/monthLock.ts`(60줄 이하):
   - `export const monthLockQuerySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }).strict();`, `export const monthLockWriteSchema = monthLockQuerySchema.extend({ locked: z.boolean() }).strict();`
   - `getMonthLock(client, companyId, month)`: `SELECT is_locked, locked_at, locked_by FROM app.module_closing_lock WHERE company_id = $1 AND module_type = 'ACCOUNTING' AND lock_year_month = ($2 || '-01')::date AND cancelled_at IS NULL` → 행 없으면 `{ month, locked: false, locked_at: null, locked_by: null }`, 있으면 `{ month, locked: row.is_locked, locked_at: row.locked_at, locked_by: row.locked_by }`.
   - `setMonthLock(client, companyId, memberId, month, locked)`: `INSERT INTO app.module_closing_lock (company_id, created_by, module_type, lock_year_month, is_locked, locked_at, locked_by) VALUES ($1, $2, 'ACCOUNTING', ($3 || '-01')::date, $4, clock_timestamp(), $2) ON CONFLICT (company_id, module_type, lock_year_month) DO UPDATE SET is_locked = EXCLUDED.is_locked, locked_at = CASE WHEN EXCLUDED.is_locked THEN clock_timestamp() ELSE app.module_closing_lock.locked_at END, locked_by = CASE WHEN EXCLUDED.is_locked THEN EXCLUDED.locked_by ELSE app.module_closing_lock.locked_by END, updated_at = clock_timestamp(), updated_by = $2` 후 getMonthLock 결과를 돌려준다.
2. 새 라우트 `src/app/api/v2/finance/month-locks/route.ts`: `GET = financeRoute({ method: 'GET', readOnly: true, action: 'read', resourceType: 'module_closing_lock', schema: monthLockQuerySchema, handler: ctx => getMonthLock(ctx.client, ctx.companyId, ctx.input.month) })`, `POST = financeRoute({ method: 'POST', action: 'approve', resourceType: 'module_closing_lock', schema: monthLockWriteSchema, requireMfa: true, successStatus: 200, handler: ctx => setMonthLock(ctx.client, ctx.companyId, ctx.memberId, ctx.input.month, ctx.input.locked) })`. financeRoute 에 readOnly·GET 이 안 맞으면 `defineRoute`(`@/server/http/defineRoute`)를 같은 옵션으로 쓴다.
3. `src/hooks/finance/useMonthLock.ts`: `:37-41` 을 `const data = await v2Fetch<MonthLockStatus>(\`/api/v2/finance/month-locks?month=${encodeURIComponent(queryMonth)}\`, { companyId: companyCode })`, `:63-71` 을 `v2Fetch(같은 경로 없이 '/api/v2/finance/month-locks', { method: 'POST', body: JSON.stringify({ month: targetMonth, locked }), companyId: companyCode })`. companyCode 는 `useAuth().appUser?.company_code`(useClientLedger.ts:10-11 과 같은 방식). 오류 문구는 `err.message` 그대로.
4. `src/hooks/finance/useClientLedger.ts`: fetchSummaries 를 `Promise.all([v2Fetch('/api/v2/engines/openitem/balances?ledger_side=' + side, { companyId: companyCode }), v2Fetch('/api/v2/r/parties?limit=100', { companyId: companyCode })])` 로 바꾸고 이름은 parties 의 `legal_name || trade_name || party_code`, 없으면 party_id. `:41-47` 옛 경로 분기 삭제(실패하면 catch 의 빈 배열). fetchCounterparties `:98` 을 v2Fetch 로, `:109-115` 삭제. addCounterparty `:163-172` 를 v2Fetch POST 로, `:174-182` 삭제(실패하면 그대로 throw). 상세·더보기·수기 등록 줄은 건드리지 마라.
5. `src/hooks/finance/useLedgerAllocations.ts`: `:63-71` 을 `const data = await v2Fetch('/api/v2/engines/openitem/run', { method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify({ allocations }), companyId: targetCompany })`, `:115-119` 을 `const data: any = await v2Fetch(\`/api/v2/engines/openitem/aging?ledger_side=${side}${query}\`, { companyId: targetCompany })`. 제안·해제 줄은 건드리지 마라.
6. `src/hooks/__tests__/fu2OpenItemAging.test.ts`: 전역 fetch 목(`:36-98`)과 `@/lib/v2/auth` 목(`:24-26`)을 v2Fetch 목(mrpResponse.ui.test.tsx:8-9 방식)으로 바꾸고, 같은 응답 본문을 v2Fetch 목이 돌려주게 한다. 기존 expect 4개는 대상만 fetchMock → v2Fetch 로 바꾸고 경로·본문 기대값은 그대로 둔다. expect 개수가 줄면 안 된다.

## 금지
- 단언 삭제·완화·skip, 기대값 변경, 옛 Firestore 경로로 넘어가는 분기 남기기, 상세·수기·제안·해제 경로 수정, `src/server/finance/w4/period.ts` 수정, 마이그레이션 추가, 범용 자원 readOnly 해제.
- module_closing_lock INSERT/UPDATE 가 권한(42501)으로 실패하면 grant 를 열지 말고 보고서에 오류 원문과 파일:줄을 적고 멈춘다.

## 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다. `REPORT_PGR59-FIN.md`: 바뀐 파일과 줄 수, verify 단계별 결과, 시험 이름별 PASS, §0 에서 구현 전 실패를 확인한 시험 이름, 남은 막음 표(옛 경로가 남은 곳: useClientLedger.ts 상세·더보기·수기, useLedgerAllocations.ts 제안·해제 — 파일:줄과 기다리는 v2 서버). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR59-FIN: 재무 훅 v2Fetch 전환, 월 마감 잠금 v2 라우트"`. 커밋 전 금지 재확인: `src/server/finance/w4/period.ts:24-28` 수정 금지, owns 밖 커밋 금지.
