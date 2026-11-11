---
intent: "PGR58-PTL — ① v2 포털 초대 생성·목록·취소 라우트에 권한 검사가 없어 아무 직원이나 거래처 포털 초대를 만들 수 있는 구멍을 막는다 ② 포털 원장 공개 설정(portal.show_ledger)을 v2 에 만든다(저장 라우트, 포털 me 응답, 꺼지면 원장 라우트 403) ③ PGR55 후속: 포털 요약 잔액이 전표 없는 미결 항목을 더하지 않게 원장 명세와 같은 내부 조인으로 바꾼다."
risk: high
attempt: 1
owns:
  - src/app/api/v2/portal/invites/route.ts
  - src/app/api/v2/portal/invites/[id]/revoke/route.ts
  - src/app/api/v2/portal/settings/route.ts
  - src/app/api/v2/portal/ledger/route.ts
  - src/server/portal/w4/settings.ts
  - src/server/portal/w4/principals.ts
  - src/server/portal/w4/types.ts
  - src/server/portal/w4/schemas.ts
  - src/server/portal/w4/summary.ts
  - tests/pg/pgr58_portal_admin_guard.test.ts
  - REPORT_PGR58-PTL.md
owns_source: "기존 파일 수정 7개(초대 라우트 2개에 action·resourceType 추가, 원장 라우트에 설정 확인 1줄, principals.ts 반환에 settings, types.ts PortalMeDto 에 settings, schemas.ts 에 설정 스키마, summary.ts 조인 3줄), 새 파일 4개(설정 라우트, 설정 서버 함수, PG 시험, 보고서)."
tests_checked: "초대 라우트 시험 tests/pg/w4_u_invites.test.ts(:33 staffToken = env.seed.userAId 즉 memberA, 시드 tests/pg/fixtures/pgr3_0_fixture.ts:100-111 에서 party 에 create·read·update·cancel·approve grant 보유 → 새 검사 통과), tests/pg/w4_u_http.test.ts, tests/pg/w4_u_scope.test.ts. me 응답 시험 tests/pg/w4_u_auth.test.ts, tests/pg/w4_u_patch_me.test.ts. 원장·요약 시험 tests/pg/pgr47_portal_ledger_statement.test.ts, tests/pg/pgr48_portal_ledger_boundary.test.ts, tests/pg/pgr50_portal_bundle.test.ts, tests/pg/pgr55_portal_summary_posted.test.ts. 전부 verify 에 넣고 수정하지 않는다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr58_portal_admin_guard.test.ts tests/pg/w4_u_invites.test.ts tests/pg/w4_u_http.test.ts tests/pg/w4_u_scope.test.ts tests/pg/w4_u_auth.test.ts tests/pg/w4_u_patch_me.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts tests/pg/pgr48_portal_ledger_boundary.test.ts tests/pg/pgr50_portal_bundle.test.ts tests/pg/pgr55_portal_summary_posted.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---
# PGR58-PTL 포털 초대 권한 구멍 + 원장 공개 설정 + 요약 잔액 내부 조인

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/app/api/v2/portal/invites/route.ts:5-18` POST, `:20-28` GET, `src/app/api/v2/portal/invites/[id]/revoke/route.ts:4-12` POST 는 defineRoute 에 `action`·`resourceType` 이 없다. `src/server/http/defineRoute.ts:93-102` 는 둘 다 있을 때만 permission_grant 를 검사한다 → **지금은 활성 멤버면 누구나 초대 생성·취소·목록 조회 가능.**
- 시드(`tests/pg/fixtures/pgr3_0_fixture.ts`): memberA(env.seed.userAId)는 resource_type 'party' 에 create/read/update/cancel/approve grant(:100-111). 읽기전용 회원 `env.readOnlyMemberId`·`env.readOnlyUserAuthId` 는 'party' read 만(:113-130). 토큰은 `createTestToken(authUserId, { aal: 'aal2' })`(본보기 `tests/pg/w4_u_invites.test.ts:33`).
- 회사 설정: 표 `app.company_setting`(`db/migrations/0001_init.sql:141-150`: setting_key, value jsonb, effective_from, cancelled_at), 쓰기 함수 `app.manage_company_setting(p_action 'SET'|'CANCEL', p_company_id, p_setting_key, p_value, p_setting_id)`(`:3624-3649`, SET 은 새 행 insert, CANCEL 은 그 id 행 취소). 호출 본보기 `src/server/finance/w4/journalTools.ts:46-47`, 조회 본보기 `:53`.
- 포털 me: `src/server/portal/w4/principals.ts:4-36` getPrincipalProfile, 타입 `src/server/portal/w4/types.ts:152-162` PortalMeDto. 화면 기본값 `src/components/portal/PortalContext.tsx:62` 가 `data.settings || { show_ledger: true }` → 응답에 `settings: { show_ledger: boolean }` 를 넣으면 화면은 그대로 동작한다(화면 파일은 고치지 않는다).
- 포털 원장 라우트 `src/app/api/v2/portal/ledger/route.ts:5-15`(definePortalRoute, handler 인자 `{ client, session, input }`, session.companyId 있음).
- 요약 `src/server/portal/w4/summary.ts:36-37` 이 `LEFT JOIN app.journal_line jl ...`, `LEFT JOIN app.journal_entry je ...`, `:49` 가 `AND (je.status = 'POSTED' OR je.id IS NULL)`. `app.open_item.journal_line_id` 는 NOT NULL 이지만 journal_line 외래키가 없다 → 전표 줄이 없는 미결 항목이 요약에는 더해지고 원장 명세(`src/server/portal/w4/ledger.ts:68` 내부 JOIN)에는 빠진다.
- 원장 행 넣기 본보기 `tests/pg/pgr55_portal_summary_posted.test.ts` 의 insertLedgerItem(이 새 시험 파일 안에 옮겨 쓴다), 포털 셋업 `tests/pg/pgr50_portal_bundle.test.ts:56-70`(initTestDb, setPool, portal_principal INSERT, createTestToken).

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr58_portal_admin_guard.test.ts`(200줄 이하)를 먼저 쓰고 G1·G3·S1·S2·S4·O1 이 §1 전에 실패하는지 확인한다.

| 이름 | 준비 | 단언 |
|---|---|---|
| G1 읽기전용 초대 생성 거부 | 읽기전용 회원 aal2 토큰, POST /api/v2/portal/invites {party_id: env.seed.partyId, expires_at: 7일 뒤 ISO} + Idempotency-Key | status 403, code 'FORBIDDEN'; 호출 전후 app.portal_invite 건수 같음 |
| G2 권한자 초대 생성 | memberA aal2 토큰, 같은 본문(새 키) | status 201, 응답에 token 있음 |
| G3 읽기전용 취소 거부 | G2 초대 id, 읽기전용 aal2 토큰 POST /api/v2/portal/invites/{id}/revoke | status 403; 그 초대 status 'PENDING' 그대로 |
| G4 읽기전용 목록 허용 | 읽기전용 토큰 GET /api/v2/portal/invites | status 200 |
| S1 기본값 | 설정 행 없음, 포털 토큰 GET /api/v2/portal/me | body.settings.show_ledger === true |
| S2 끄기 | memberA aal2 PUT /api/v2/portal/settings {show_ledger:false} + Idempotency-Key | status 200, body.show_ledger === false; me 의 settings.show_ledger === false; company_setting 에서 setting_key 'portal.show_ledger' 이고 cancelled_at IS NULL 인 행 정확히 1개 |
| S3 다시 켜기 | 같은 PUT {show_ledger:true}(새 키) | me true; 현재 행 1개, 취소된 행 1개 |
| S4 꺼지면 원장 차단 | S2 상태로 만든 뒤 포털 토큰 GET /api/v2/portal/ledger | status 403, code 'PORTAL_LEDGER_HIDDEN'; 같은 상태에서 GET /api/v2/portal/summary 는 200 |
| S5 읽기전용 설정 거부 | 읽기전용 aal2 PUT /api/v2/portal/settings | status 403; 현재 행 수 변화 없음 |
| O1 전표 없는 미결 제외 | 새 거래처에 AR POSTED 100000 1건(insertLedgerItem) + app.open_item 1건 직접 INSERT(journal_line_id 는 존재하지 않는 새 uuid, ledger_side 'AR', status 'OPEN', original_amount_krw 40000) | summary receivable_balance === 100000, 원장 명세 마지막 balance 와 같음 |

## §1 구현
1. `src/app/api/v2/portal/invites/route.ts`: POST 에 `action: 'update', resourceType: 'party'`, GET 에 `action: 'read', resourceType: 'party'`. `src/app/api/v2/portal/invites/[id]/revoke/route.ts` POST 에 `action: 'update', resourceType: 'party'`. 그 외 줄은 바꾸지 마라(거래처에 포털 접근을 주는 일이라 거래처 수정 권한으로 묶는다 — 클로드 결정).
2. 새 파일 `src/server/portal/w4/settings.ts`(50줄 이하):
   - `export const PORTAL_SHOW_LEDGER_KEY = 'portal.show_ledger';`
   - `getPortalShowLedger(client: PoolClient, companyId: string): Promise<boolean>`: `SELECT value FROM app.company_setting WHERE company_id = $1 AND setting_key = $2 AND cancelled_at IS NULL ORDER BY effective_from DESC LIMIT 1`; 행이 없으면 true, 있으면 `value.show_ledger === false ? false : true`.
   - `setPortalShowLedger(client: PoolClient, companyId: string, show: boolean): Promise<{ show_ledger: boolean }>`: 현재 행들(cancelled_at IS NULL)의 id 를 읽어 각각 `SELECT app.manage_company_setting('CANCEL', $1, $2, '{}'::jsonb, $3)` 후 `SELECT app.manage_company_setting('SET', $1, $2, $3::jsonb)` 값 `JSON.stringify({ show_ledger: show })`. 반환 `{ show_ledger: show }`.
3. `src/server/portal/w4/schemas.ts` 에 `export const portalSettingsSchema = z.object({ show_ledger: z.boolean() }).strict();`
4. 새 라우트 `src/app/api/v2/portal/settings/route.ts`: `export const PUT = defineRoute({ method: 'PUT', requireMfa: true, action: 'update', resourceType: 'party', schema: portalSettingsSchema, handler: (ctx) => setPortalShowLedger(ctx.client, ctx.companyId, ctx.input.show_ledger) })`.
5. `src/server/portal/w4/types.ts` PortalMeDto 에 `settings: { show_ledger: boolean };`. `src/server/portal/w4/principals.ts` 반환 객체에 `settings: { show_ledger: await getPortalShowLedger(client, session.companyId) }`.
6. `src/app/api/v2/portal/ledger/route.ts` handler 첫 줄: `if (!(await getPortalShowLedger(client, session.companyId))) throw new HttpError(403, 'PORTAL_LEDGER_HIDDEN', '원장 조회가 허용되지 않았습니다');`(HttpError 는 `@/server/http/errors`).
7. `src/server/portal/w4/summary.ts`: `:36-37` 두 줄의 `LEFT JOIN` 을 `JOIN` 으로, `:49` 를 `AND je.status = 'POSTED'` 로.

## 금지
- 단언 삭제·완화·skip, 기존 시험 파일 수정, 픽스처 수정, `src/server/http/defineRoute.ts`·`src/server/portal/w4/ledger.ts`·`src/components/portal/PortalContext.tsx` 수정, RLS·grant 를 여는 마이그레이션 추가, 권한 검사를 끄는 옵션 추가.
- 시험이 RLS 때문에 company_setting 을 못 읽어 실패하면 정책을 열지 말고 보고서에 오류 원문과 파일:줄을 적고 멈춘다.

## 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다. `REPORT_PGR58-PTL.md`: 바뀐 파일과 줄 수, verify 단계별 결과, 시험 이름별 PASS, §0 에서 구현 전 실패를 확인한 시험 이름, 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR58-PTL: 포털 초대 권한 검사, 원장 공개 설정, 요약 잔액 내부 조인"`. 커밋 전 금지 재확인: `src/server/http/defineRoute.ts:93-102` 수정 금지, owns 밖 커밋 금지.
