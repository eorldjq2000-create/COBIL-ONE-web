---
intent: "PGR80-SMALLFIX: 포털 초대 수락이 cobil_app 역할에서 항상 400 이 되는 결함(route.ts:44-53 이 컨텍스트 없이 RLS 테이블을 읽음)을 SECURITY DEFINER 함수로 고치고, 출하 응답의 skippedLinks(회계 전표 미생성)를 화면이 버리는 것을 경고 토스트로 보이게 하고, 자동갱신 예외를 로그로 남긴다"
risk: high
base: "68fbd213"
bundle: "소형 2건(skippedLinks 토스트 3파일+로캘 4파일, renewal.ts 로그 1줄)을 포털 초대 수락 결함 계약 §2·§3 으로 묶었다"
owns:
  - db/migrations/0064_portal_invite_accept.sql
  - src/server/portal/w4/invites.ts
  - src/app/api/v2/portal/invites/accept/route.ts
  - tests/pg/pgr80_portal_accept_cobil_app.test.ts
  - src/app/[lang]/orders/shipments/components/ShipmentRowActions.tsx
  - src/components/sales/frames/SalesShipmentFrame.tsx
  - src/lib/v2/__tests__/skippedLinks_toast.ui.test.tsx
  - src/locales/ko.json
  - src/locales/en.json
  - src/locales/ja.json
  - src/locales/zh.json
  - src/server/billing/autopay/renewal.ts
  - REPORT_PGR80-SMALLFIX.md
owns_source: "클로드 조사(rebuild/pgr35-all HEAD 68fbd213). acceptPortalInvite 호출부는 src/app/api/v2/portal/invites/accept/route.ts:67 하나. accept 라우트를 import 하는 시험은 tests/pg/w4_u_invites.test.ts:7, tests/pg/w4_u_http.test.ts:7 둘(둘 다 postgres 접속이라 RLS 우회). 마지막 마이그레이션은 0063_portal_begin_request.sql. 선례 app.accept_invite 는 0008_member_invite.sql:90-129(security definer, revoke public, grant cobil_app). app.portal_begin_request 는 0063:1-75(principal ACTIVE 필요, ctx_verified 설정). 멱등성은 src/server/http/idempotency.ts(acquireOrWaitIdempotentRecord 가 outbox_event 에 선점 INSERT, saveIdempotentRecord 는 UPDATE 만). skippedLinks 는 src/server/logistics/w4/shipment.ts:101,189, directShipment.ts:127 에서 응답에 들어가고 화면 참조 0건. ShipmentRowActions.tsx 를 import 하는 시험은 src/lib/v2/__tests__/idem_b2.ui.test.tsx(187줄, 손대지 않는다). renewalSubscriptions 호출부는 src/app/api/v2/cron/subscription-renewal/route.ts:13 하나."
tests_checked: "지킬 시험(단언 변경 금지): tests/pg/w4_u_invites.test.ts, tests/pg/w4_u_http.test.ts, tests/pg/pgr71_portal_cobil_app.test.ts, tests/pg/begin_request.test.ts, tests/pg/w4_bs2_autopay_renewal.test.ts, src/lib/v2/__tests__/idem_b2.ui.test.tsx."
verify: npm run check-i18n && npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/lib/v2/__tests__ && npx vitest run -c vitest.pg.config.mts tests/pg/pgr80_portal_accept_cobil_app.test.ts tests/pg/w4_u_invites.test.ts tests/pg/w4_u_http.test.ts tests/pg/pgr71_portal_cobil_app.test.ts tests/pg/begin_request.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR80-SMALLFIX 포털 초대 수락 cobil_app 결함 + skippedLinks 토스트 + 자동갱신 예외 로그

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/app/api/v2/portal/invites/accept/route.ts:44-53` 은 `BEGIN` 만 하고 `app.begin_request` 없이 `app.portal_invite` 를 읽는다. RLS 정책(0001_init.sql:3880-3898, `company_id = app.current_company_id()`)과 `app.current_company_id()`(0001:3411-3414, ctx_verified 아니면 null) 때문에 cobil_app 에서는 0행이다. `acceptPortalInvite`(invites.ts:51-112)의 SQL 6개도 같은 이유로 0행 → 항상 400 INVALID_INVITE.
- 초대 수락자는 아직 회사 멤버도 포털 주체도 아니므로 `app.begin_request`(멤버 필요, 0031:94)도 `app.portal_begin_request`(principal 필요, 0063:11-18)도 수락 **전에는** 쓸 수 없다. 그래서 수락 자체를 SECURITY DEFINER 함수로 옮긴다(선례 0008:90 accept_invite).
- 수락 **후에는** principal 이 생겼으므로 같은 트랜잭션에서 `app.portal_begin_request(auth_user_id, principal_id, company_id)` 로 컨텍스트를 세운 뒤 멱등성 기록(outbox_event, RLS 대상)을 쓴다.
- 지금 시험 `w4_u_http.test.ts:92-130`(5번) 은 같은 Idempotency-Key 재요청이 200·같은 principal_id 를 돌려주기를, `w4_u_invites.test.ts` 4번은 다른 키로 재요청 시 400 `INVITE_ALREADY_USED`·본문에 company_id 없음을, 5번은 만료 시 400 `INVITE_EXPIRED` 를 요구한다. 이 단언을 그대로 지킨다.
- 줄 수 상한: 모든 파일 200줄 이하. 지금 route.ts 94, invites.ts 130, ShipmentRowActions.tsx 165, SalesShipmentFrame.tsx 161, renewal.ts 173.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr80_portal_accept_cobil_app.test.ts` 를 새로 만든다. 준비부는 `tests/pg/pgr71_portal_cobil_app.test.ts` 의 import·beforeAll·afterAll 구조를 따르되 initTestDb 이름은 `'pgr80_accept'`. beforeAll 끝에서 `setPool({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName })` 로 **cobil_app** 풀을 쓰고, 상태 확인용 `adminClient`(adminConfig, postgres)를 따로 연다. 초대는 `src/app/api/v2/portal/invites/route.ts` 의 POST 를 `createTestToken(env.seed.userAId, { aal: 'aal2' })` 토큰으로 부른다(w4_u_invites.test.ts:15-24 sendInvite 와 같은 본문). §1·§2 전에 돌려 A1·A2·A5 실패를 보고서에 적는다.

| 이름 | 준비·호출 | 기대 |
|---|---|---|
| A1 `'cobil_app 에서 초대 수락이 200 이고 principal 이 생긴다'` | 초대 1건 → 새 사용자 토큰(`createTestToken(crypto.randomUUID())`)으로 accept POST | 200, 본문 `principal_id`·`company_id`(=companyAId)·`party_id`(=seed.partyId); adminClient 로 `SELECT status FROM app.portal_invite WHERE id=$1` → `'ACCEPTED'`; `SELECT status, auth_user_id FROM app.portal_principal WHERE id=$1` → `'ACTIVE'`, 그 사용자 id |
| A2 `'같은 Idempotency-Key 재요청은 200 과 같은 principal_id'` | A1 처럼 수락 → 같은 토큰·같은 키·같은 본문으로 한 번 더 | 두 번째 200, `principal_id` 같음 |
| A3 `'다른 키로 재요청하면 400 INVITE_ALREADY_USED, company_id 노출 없음, 멱등 기록 0'` | 수락 → 같은 사용자·다른 키로 한 번 더 | 400, `error.code='INVITE_ALREADY_USED'`, `JSON.stringify(body)` 에 companyAId 없음; adminClient `SELECT count(*)::int FROM app.outbox_event WHERE topic='idempotency' AND dedupe_key=$1`(두 번째 키) → `0` |
| A4 `'다른 사용자가 이미 수락된 초대로 요청하면 400 INVITE_ALREADY_USED'` | 사용자 X 수락 → 사용자 Y 로 같은 초대 토큰 | 400, `INVITE_ALREADY_USED`, 본문에 companyAId 없음; Y 의 portal_principal 행 0 |
| A5 `'만료 초대는 400 INVITE_EXPIRED 이고 초대 상태가 EXPIRED 로 남는다'` | `expires_at` 을 1시간 전으로 초대 → 수락 | 400, `INVITE_EXPIRED`; adminClient 로 그 초대 status → `'EXPIRED'` |
| A6 `'없는 토큰은 400 INVALID_INVITE'` | `body: { token: 'x'.repeat(43) }`(schemas.ts:13 최소 16자 통과) | 400, `INVALID_INVITE` |
| A7 `'함수 권한: PUBLIC 실행 불가, cobil_app 실행 가능'` | adminClient `SELECT has_function_privilege('public', 'app.accept_portal_invite(bytea, uuid)', 'EXECUTE') AS p, has_function_privilege('cobil_app', 'app.accept_portal_invite(bytea, uuid)', 'EXECUTE') AS c` | `p=false`, `c=true` |

## §1 마이그레이션 `db/migrations/0064_portal_invite_accept.sql` (새 파일, 아래 그대로)
```sql
create function app.accept_portal_invite(p_token_hash bytea, p_auth_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_inv record;
  v_pid uuid;
begin
  if p_auth_user_id is null or p_token_hash is null then
    return jsonb_build_object('ok', false, 'error', 'INVALID_INVITE');
  end if;
  select id, company_id, party_id, expires_at, status into v_inv
    from app.portal_invite where token_hash = p_token_hash
    order by created_at limit 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'INVALID_INVITE');
  end if;
  if v_inv.status <> 'PENDING' then
    if v_inv.status = 'ACCEPTED' then
      select id into v_pid from app.portal_principal
        where company_id = v_inv.company_id and auth_user_id = p_auth_user_id
          and party_id = v_inv.party_id and status = 'ACTIVE';
      if found then
        return jsonb_build_object('ok', false, 'error', 'INVITE_ALREADY_USED',
          'company_id', v_inv.company_id, 'principal_id', v_pid);
      end if;
    end if;
    return jsonb_build_object('ok', false, 'error', 'INVITE_ALREADY_USED');
  end if;
  if v_inv.expires_at < clock_timestamp() then
    update app.portal_invite set status = 'EXPIRED' where id = v_inv.id;
    return jsonb_build_object('ok', false, 'error', 'INVITE_EXPIRED');
  end if;
  update app.portal_invite set status = 'ACCEPTED' where id = v_inv.id;
  insert into app.portal_principal (company_id, party_id, auth_user_id, status)
    values (v_inv.company_id, v_inv.party_id, p_auth_user_id, 'ACTIVE')
    on conflict (company_id, auth_user_id)
    do update set party_id = excluded.party_id, status = 'ACTIVE'
    returning id into v_pid;
  return jsonb_build_object('ok', true, 'principal_id', v_pid,
    'company_id', v_inv.company_id, 'party_id', v_inv.party_id);
end; $$;

revoke all on function app.accept_portal_invite(bytea, uuid) from public;
grant execute on function app.accept_portal_invite(bytea, uuid) to cobil_app;
```
- `company_id`·`principal_id` 를 돌려주는 실패는 **호출자 본인이 그 초대로 만든 활성 principal 일 때만**이다(남의 초대 회사 노출 금지). 이 조건을 넓히지 마라.
- 감사 트리거 등이 컨텍스트를 요구해 함수 안 INSERT/UPDATE 가 실패하면, 함수 안에서 우회 설정(row_security off, set_config 로 ctx_verified 위조)을 **하지 말고** 멈추고 보고서에 오류 원문을 적는다.

## §2 invites.ts · accept/route.ts
### invites.ts
- `acceptPortalInvite`(51-112줄) 본문을 SQL 함수 한 번 호출로 바꾼다. 시그니처는 `(client: PoolClient, token: string, authUserId: string): Promise<PortalInviteAcceptResult>`.
  - `tokenHash = crypto.createHash('sha256').update(token).digest()` (지금 56줄 그대로)
  - `const { rows } = await client.query('SELECT app.accept_portal_invite($1::bytea, $2::uuid) AS r', [tokenHash, authUserId]); return rows[0].r;`
- 같은 파일에 export 추가:
  - `type PortalInviteAcceptResult = { ok: true; principal_id: string; company_id: string; party_id: string } | { ok: false; error: 'INVALID_INVITE' | 'INVITE_ALREADY_USED' | 'INVITE_EXPIRED'; company_id?: string; principal_id?: string }`
  - `PORTAL_INVITE_ERROR_MESSAGES = { INVALID_INVITE: '유효하지 않거나 이미 사용된 초대입니다', INVITE_ALREADY_USED: '이미 처리되었거나 취소된 초대입니다', INVITE_EXPIRED: '초대 유효기간이 만료되었습니다' } as const` (지금 67·72·77줄 문구 그대로)
- invites.ts 의 다른 함수(listCompanyInvites 등)는 건드리지 않는다.

### route.ts 44-81줄을 아래 흐름으로 바꾼다 (1-43줄 인증·키·JSON·스키마 검사, 82-94줄 catch/finally 는 그대로)
1. `pool.connect()`, `BEGIN`.
2. `const r = await acceptPortalInvite(client, parseResult.data.token, authUser.id); const requestHash = computeRequestHash(rawText);`
3. `r.ok` 이면:
   - `await client.query('SELECT app.portal_begin_request($1::uuid, $2::uuid, $3::uuid)', [authUser.id, r.principal_id, r.company_id]);`
   - `const idem = await acquireOrWaitIdempotentRecord(client, r.company_id, idempotencyKey, requestHash);` — `CACHED` 이면 `ROLLBACK` 후 캐시 응답(지금 60-63줄 모양)을 돌려준다.
   - `const result = { principal_id: r.principal_id, company_id: r.company_id, party_id: r.party_id };` → `saveIdempotentRecord(client, r.company_id, idempotencyKey, { requestHash, responseStatus: 200, responseBody: result })` → `COMMIT` → 200 `result`.
4. `!r.ok && r.error === 'INVITE_ALREADY_USED' && r.company_id && r.principal_id` 이면:
   - 같은 `portal_begin_request` 호출 → `acquireOrWaitIdempotentRecord(...)`.
   - `CACHED` 이면 `COMMIT` 후 캐시 응답.
   - `PROCEED` 이면(다른 키) `ROLLBACK`(방금 만든 선점 행을 남기지 않으려고) 후 `httpErrorResponse(new HttpError(400, 'INVITE_ALREADY_USED', PORTAL_INVITE_ERROR_MESSAGES.INVITE_ALREADY_USED))`.
5. `!r.ok && r.error === 'INVITE_EXPIRED'` 이면 `COMMIT`(EXPIRED 상태 저장) 후 `httpErrorResponse(new HttpError(400, 'INVITE_EXPIRED', ...))`.
6. 그 밖의 `!r.ok` 는 `ROLLBACK` 후 `httpErrorResponse(new HttpError(400, r.error, PORTAL_INVITE_ERROR_MESSAGES[r.error]))`.
- 에러 응답 본문에 `company_id`·`principal_id` 를 넣지 마라(시험 A3·A4, w4_u_invites 4번).
- 지금 49-53줄 probe 쿼리와 56-65줄 블록은 위 흐름으로 대체돼 없어진다. Idempotency-Key 필수 검사(24-27줄)는 남긴다.
- `HttpError` import 는 `@/server/http/errors` 에서 추가.

## §3 skippedLinks 경고 토스트
문구(한국어 원문이 키): `'출하는 처리됐지만 회계 전표가 자동으로 만들어지지 않았습니다. 회계 설정을 확인하세요.'`
- `ShipmentRowActions.tsx:65` 의 `await v2Fetch(...)` 를 `const res = await v2Fetch<{ skippedLinks?: string[] }>(...)` 로 받고, 71줄 `toast.success(...)` 바로 다음 줄에 `if (res?.skippedLinks?.length) toast.warning(t('출하는 처리됐지만 회계 전표가 자동으로 만들어지지 않았습니다. 회계 설정을 확인하세요.'));`
- 같은 파일 103-108줄(handleConfirmWithSerials) 에도 똑같이.
- `SalesShipmentFrame.tsx:64` `await v2Mutate(...)` 를 `const res = await v2Mutate<{ skippedLinks?: string[] }>(...)` 로 받고 70줄 `toast.success(...)` 다음 줄에 같은 `if` 한 줄.
- `t('...')` 안에 문자열을 **직접** 쓴다(상수로 빼면 check-i18n 이 못 본다).
- 로캘 4개 파일에 키 추가(기존 `"출하가 확정되었습니다."` 줄 근처, JSON 형식 유지, BOM 없이):
  - ko: 원문 그대로
  - en: `"Shipment processed, but the accounting journal entry was not created automatically. Please check your accounting settings."`
  - ja: `"出荷は処理されましたが、会計伝票が自動作成されませんでした。会計設定をご確認ください。"`
  - zh: `"发货已处理，但未自动生成会计凭证。请检查会计设置。"`
- 시험 `src/lib/v2/__tests__/skippedLinks_toast.ui.test.tsx` 새 파일. mock 준비는 `idem_b2.ui.test.tsx:1-36` 을 복사(idem_b2 파일 자체는 수정 금지). dummyShipment 는 idem_b2.ui.test.tsx:38-43 과 같게.
  - K1 `'skippedLinks 가 있으면 성공 토스트와 함께 경고 토스트'`: `v2Fetch.mockResolvedValueOnce({ skippedLinks: ['L2'] })` → `출하 확정` 클릭 → `한 번 더 누르면 확정` 클릭 → `toast.success` 1회, `toast.warning` 이 위 한국어 문구로 1회.
  - K2 `'skippedLinks 가 없으면 경고 토스트 없음'`: `mockResolvedValueOnce({ ok: true })` → 같은 클릭 → `toast.warning` 0회.

## §4 renewal.ts 예외 로그
- `src/server/billing/autopay/renewal.ts:149` `} catch {` → `} catch (err) {`, 바로 다음 줄(`summary.errors++;` 앞)에:
  `console.error('[autopay.renewal] renewal_error', { subscriptionId: route.subscription_id, code: String((err as { code?: unknown })?.code ?? (err instanceof Error ? err.name : 'unknown')) });`
- 에러 message·stack·카드/빌링키 값은 로그에 넣지 마라(error-leak-guard). 166줄 내부 catch 는 그대로. SUSPENDED 전환 규칙 등 동작은 바꾸지 않는다.
- lint 가 `no-console` 로 막으면 같은 줄 위에 `// eslint-disable-next-line no-console` 를 붙인다.

## 완료
- verify 전체 exit 0.
- `REPORT_PGR80-SMALLFIX.md`: §0 실패 기록(A1·A2·A5 수정 전 실패 메시지), 각 § 변경 파일:줄, 시험 결과 숫자, 남은 막음(없으면 "없음").
- 커밋 1개: `fix(portal): PGR80 포털 초대 수락 cobil_app 결함, 출하 전표 미생성 경고, 자동갱신 예외 로그`

## 금지
- 기존 시험 단언 삭제·완화·skip, 기대값 변경 금지(tests_checked 목록).
- `row_security`, `BYPASSRLS`, `set_config('app.ctx_verified'` 를 새 코드에 쓰지 마라. 수락 경로를 postgres 접속으로 바꾸지 마라.
- 수락 실패를 503 으로 바꾸거나 라우트를 막지 마라.
- idem_b2.ui.test.tsx:1-187 수정 금지, owns 밖 파일 수정 금지. 다른 마이그레이션 수정 금지.
