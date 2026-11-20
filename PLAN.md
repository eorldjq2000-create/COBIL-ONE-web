---
intent: "PGR146-ACCLOG: 새 빌드(Supabase 로그인)에서 개인정보 다운로드 11곳이 전부 막힌다. src/lib/audit/accessBeacon.ts:87 의 logPiiDownload 는 기록 실패 시 다운로드를 멈추는데(:92-100), 기록을 받는 옛 라우트 src/app/api/audit/access/route.ts:20 은 Firebase 토큰만 받아(verifyUser) 항상 401 이다. 같은 401 이 src/lib/apiClient.ts:46 notifyLegacyResponse 로 '이전 중' 안내까지 띄운다. PG 접근 로그(app.access_log)에 화면·대상자·건수·검색어 열을 더하고, v2 POST 라우트로 기록하게 바꾼다(개인정보 안전성 확보조치 기준 §8 접속기록)"
risk: medium
base: f11810e5
bundle: "접근 로그 v2 전환 1건 — 마이그레이션·라우트·비컨·시험이 한 흐름이라 나누지 않음"
owns:
  - db/migrations/0072_access_log_client_event.sql
  - src/app/api/v2/operations/access-logs/client-events/route.ts
  - src/lib/audit/accessBeacon.ts
  - src/lib/audit/accessBeacon.test.ts
  - tests/pg/pgr146_access_log_client_event.test.ts
  - REPORT.md
owns_source: "클로드·서브에이전트 확인(f11810e5, 11-20). 비컨 호출부는 VIEW 4곳(hooks/useStaffManagement.ts:97 등)·DOWNLOAD 11곳(components/staff/exportStaffExcel.ts:7, components/hr/payStubExcelExport.ts:34, hooks/hr/useWithholdingExport.ts:133, hooks/hr/useInsuranceFiling.parts.ts:22·:54, hooks/ai-search/downloadHr.ts:36·:102·:160, lib/hr/staffInvites/inviteExcel.ts:159·:176, components/settings/marketing-consent/useMarketingConsentList.ts:101) — 호출부는 함수 이름·인자를 그대로 쓰므로 바꾸지 않는다. 화면 목록은 src/lib/audit/accessLogScope.ts:38(VIEW)·:47(DOWNLOAD)·:64 SCREEN_IDS·:110 isValidScreenForKind. PG 기록 함수 선례 db/migrations/0049_access_log_download.sql:1-22(app.record_access, security definer, revoke public·grant cobil_app). app.access_log 정의 db/migrations/0001_init.sql:3280-3292, RLS :3894-3896, append-only 트리거 :4274, 보존 24개월 db/migrations/0005_hardening2_retention.sql:345. 마지막 마이그레이션 0071_manage_membership_guards.sql, scripts/db/migrate.mjs:71 이 폴더 전체를 순서대로 적용(시험 DB 자동). defineRoute 는 action·resourceType 이 없으면 권한 검사를 건너뛴다(src/server/http/defineRoute.ts:93), POST 는 Idempotency-Key 필수(:41) — v2Fetch 가 자동으로 붙인다(src/lib/v2/client.test.ts:36). v2Fetch 는 회사 헤더를 현재 회사로 채우고(src/lib/v2/requestCompany.ts:22-25) 실패 응답은 throw(src/lib/v2/client.ts:101-110), 204 는 undefined. 빈도 제한 선례 src/server/billing/coupons/couponRateLimit.ts:20-27(checkRateLimit 은 src/lib/rateLimit.ts:52, firebase 의존 없음). 옛 라우트 빈도 제한 src/app/api/audit/access/route.ts:25(120회/600초). PG 시험 선례 tests/pg/pgr50_access_log_download.test.ts:98-132, 준비 도우미 tests/pg/fixtures/pgr3_0_fixture.ts(initTestDb :71, createTestToken :26, makeReq :147), 사용 예 tests/pg/pgr138_delegation_self.test.ts:1-4"
tests_checked:
  - "src/lib/audit/accessBeacon.test.ts 는 apiFetch 를 vi.mock 하고 '/api/audit/access' 문자열은 단언하지 않는다(grep 0건) — 흉내 대상만 v2Fetch 로 바꾼다. src/lib/audit/downloadScreenIds.usage.test.ts:47-51 은 logPiiDownload( 호출 이름만 스캔하므로 함수 이름을 유지하면 무관. src/components/staff/__tests__/staffManagement.ui.test.tsx:41·src/hooks/ai-context/domainContextFetchers.scope.test.ts:14 는 accessBeacon 모듈 전체를 흉내 내 무관. 옛 라우트 시험 src/app/api/audit/access/route.test.ts 는 옛 라우트를 지우지 않으므로 그대로 통과"
verify: npx vitest run src/lib/audit/accessBeacon.test.ts src/lib/audit/downloadScreenIds.usage.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr146_access_log_client_event.test.ts tests/pg/pgr50_access_log_download.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR146-ACCLOG — 개인정보 접근 기록을 v2(PG)로

## 할 일

### §1 실패하는 PG 시험 먼저 — 새 파일 `tests/pg/pgr146_access_log_client_event.test.ts`

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { POST as recordClientEvent } from '../../src/app/api/v2/operations/access-logs/client-events/route';

// PGR146: 클라이언트 화면 조회·엑셀 다운로드 접속기록을 PG app.access_log 에 남긴다.
describe('PGR146 클라이언트 접근 기록 v2', () => {
  let env: TestEnv;
  let token: string;
  let db: Client;
  const post = (body: unknown, opts: { token?: string; companyId?: string } = {}) =>
    recordClientEvent(
      makeReq({
        method: 'POST', url: '/api/v2/operations/access-logs/client-events',
        token: opts.token ?? token, companyId: opts.companyId ?? env.seed.companyAId, body,
      })
    );
  const rows = async () =>
    (await db.query(
      `SELECT access_type, resource_type, screen, subject_ids, item_count, search_query, actor_id
       FROM app.access_log WHERE company_id = $1 AND resource_type = 'client_screen' ORDER BY occurred_at`,
      [env.seed.companyAId]
    )).rows;

  beforeAll(async () => {
    env = await initTestDb('pgr146_acl');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
  }, 120_000);
  afterAll(async () => {
    await db?.end().catch(() => {});
    await cleanupTestDb(env?.testDbName);
  });

  it('1. DOWNLOAD 기록은 201 이고 화면·대상자·건수·검색어가 한 행으로 남는다', async () => {
    const res = await post({ kind: 'DOWNLOAD', screen: 'dl.staff', ids: ['a1', 'b2'], count: 2, q: '홍길동' });
    expect(res.status).toBe(201);
    const r = await rows();
    expect(r).toHaveLength(1);
    expect(r[0].access_type).toBe('DOWNLOAD');
    expect(r[0].screen).toBe('dl.staff');
    expect(r[0].subject_ids).toEqual(['a1', 'b2']);
    expect(Number(r[0].item_count)).toBe(2);
    expect(r[0].search_query).toBe('홍길동');
    expect(r[0].actor_id).not.toBeNull();
  });

  it('2. VIEW 기록은 access_type READ 로 남는다', async () => {
    const res = await post({ kind: 'VIEW', screen: 'hr.staff', ids: [] });
    expect(res.status).toBe(201);
    const r = await rows();
    expect(r).toHaveLength(2);
    expect(r[1].access_type).toBe('READ');
    expect(r[1].screen).toBe('hr.staff');
    expect(r[1].subject_ids).toEqual([]);
  });

  it('3. 목록 밖 screen·kind 와 맞지 않는 screen·ids 51개·음수 count 는 400 이고 행이 늘지 않는다', async () => {
    const before = (await rows()).length;
    for (const body of [
      { kind: 'DOWNLOAD', screen: 'not.a.screen' },
      { kind: 'VIEW', screen: 'dl.staff' },
      { kind: 'DOWNLOAD', screen: 'dl.staff', ids: Array.from({ length: 51 }, (_, i) => `x${i}`) },
      { kind: 'DOWNLOAD', screen: 'dl.staff', count: -1 },
    ]) {
      const res = await post(body);
      expect(res.status).toBe(400);
    }
    expect((await rows()).length).toBe(before);
  });

  it('4. 토큰이 없으면 401 이고 행이 늘지 않는다', async () => {
    const before = (await rows()).length;
    const res = await recordClientEvent(
      makeReq({ method: 'POST', url: '/api/v2/operations/access-logs/client-events', companyId: env.seed.companyAId, body: { kind: 'VIEW', screen: 'hr.staff' } })
    );
    expect(res.status).toBe(401);
    expect((await rows()).length).toBe(before);
  });

  it('5. 접근 로그는 고치거나 지울 수 없다(append-only 유지)', async () => {
    await expect(db.query(`UPDATE app.access_log SET screen = 'x' WHERE resource_type = 'client_screen'`)).rejects.toThrow();
  });
});
```
- `initTestDb` 가 만드는 사용자 A 가 회사 A 의 활성 회원인지 fixture(tests/pg/fixtures/pgr3_0_fixture.ts:71 이후 seed)에서 확인하고 그대로 쓴다.
- 이 상태로 verify 의 PG vitest 를 돌려 1~4 가 실패(라우트 파일 없음)하는지 먼저 본다.

### §2 마이그레이션 — 새 파일 `db/migrations/0072_access_log_client_event.sql`

```sql
-- PGR146: 클라이언트 화면 조회·엑셀 다운로드 접속기록(개인정보 안전성 확보조치 기준 §8). 빈 값 허용 열만 더한다.
alter table app.access_log
  add column screen text,
  add column subject_ids text[],
  add column item_count integer,
  add column search_query text;

alter table app.access_log
  add constraint access_log_screen_len check (screen is null or char_length(screen) <= 64) not valid,
  add constraint access_log_subject_ids_max check (subject_ids is null or cardinality(subject_ids) <= 50) not valid,
  add constraint access_log_item_count_nonneg check (item_count is null or item_count >= 0) not valid,
  add constraint access_log_search_query_len check (search_query is null or char_length(search_query) <= 200) not valid;

create or replace function app.record_client_access(
  p_kind text, p_screen text, p_subject_ids text[], p_item_count integer, p_search_query text
)
returns void
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
begin
  if p_kind not in ('VIEW', 'DOWNLOAD') then
    raise exception 'invalid kind %', p_kind using errcode = '22023';
  end if;
  if app.current_company_id() is null then
    raise exception 'no request context' using errcode = '42501';
  end if;
  insert into app.access_log (company_id, branch_id, actor_id, impersonator_id, access_type, resource_type, resource_id, request_id,
                              screen, subject_ids, item_count, search_query)
  values (
    app.current_company_id(),
    nullif(current_setting('app.branch_id', true), '')::uuid,
    app.current_actor_id(),
    nullif(current_setting('app.impersonator_id', true), '')::uuid,
    case p_kind when 'VIEW' then 'READ' else 'DOWNLOAD' end,
    'client_screen', null,
    coalesce(app.current_request_id()::text, app.uuidv7()::text),
    p_screen, coalesce(p_subject_ids, '{}'::text[]), p_item_count, p_search_query
  );
end $$;
revoke all on function app.record_client_access(text, text, text[], integer, text) from public;
grant execute on function app.record_client_access(text, text, text[], integer, text) to cobil_app;
```
- 값 넣기 순서·request context 함수는 db/migrations/0049_access_log_download.sql:11-19 와 같다. 0049 의 app.record_access 는 그대로 둔다.

### §3 v2 라우트 — 새 파일 `src/app/api/v2/operations/access-logs/client-events/route.ts`

```ts
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { checkRateLimit } from '@/lib/rateLimit';
import { SCREEN_IDS, isValidScreenForKind } from '@/lib/audit/accessLogScope';

// PGR146: 클라이언트 개인정보 화면 조회·다운로드 접속기록. 권한 검사 없이 회사의 활성 회원이면 기록한다(본인 행위 기록).
const schema = z.object({
  kind: z.enum(['VIEW', 'DOWNLOAD']),
  screen: z.enum(SCREEN_IDS),
  ids: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).max(50).default([]),
  count: z.number().int().min(0).max(1_000_000).optional(),
  q: z.string().max(200).optional(),
});

export const POST = defineRoute({
  method: 'POST',
  schema,
  successStatus: 201,
  beforeTx: async (ctx) => {
    const r = await checkRateLimit(`v2-access-beacon:${ctx.authUser.id}`, 120, 600);
    if (!r.success) throw new HttpError(429, 'TOO_MANY_REQUESTS', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  },
  handler: async (ctx) => {
    const { kind, screen, ids, count, q } = ctx.input;
    if (!isValidScreenForKind(kind, screen)) {
      throw new HttpError(400, 'INVALID_SCREEN_FOR_KIND', '화면 구분이 기록 종류와 맞지 않습니다');
    }
    await ctx.client.query('SELECT app.record_client_access($1, $2, $3, $4, $5)', [kind, screen, ids, count ?? null, q ?? null]);
    return { recorded: true };
  },
});
```
- `SCREEN_IDS` 를 z.enum 에 넣는 방식은 옛 라우트 src/app/api/audit/access/route.ts:12 의 `z.enum(SCREEN_IDS)` 와 같게 한다. `isValidScreenForKind` 의 인자 순서·kind 값('VIEW'·'DOWNLOAD')은 src/lib/audit/accessLogScope.ts:110-115 대로, 옛 route.ts:41 의 호출과 같은 모양으로 쓴다.
- `beforeTx` 의 ctx 필드 이름(authUser.id)은 src/server/http/types.ts:5-14 BeforeTxContext 에 맞춘다.

### §4 비컨 — `src/lib/audit/accessBeacon.ts`

- :2 `import { apiFetch } from '@/lib/apiClient';` → `import { v2Fetch } from '@/lib/v2/client';`
- logPiiView 안 `await apiFetch('/api/audit/access', {` → `await v2Fetch('/api/v2/operations/access-logs/client-events', {`. 넘기는 `method: 'POST'`·`body: JSON.stringify(payload)` 는 그대로 두고 `headers: { 'content-type': 'application/json' },` 를 한 줄 더한다.
- logPiiDownload 안 `const res = await apiFetch('/api/audit/access', {` 부터 `if (res && res.ok) {` `return true;` `}` 까지(:87-94)를 아래로 바꾼다. 실패는 v2Fetch 가 throw 하므로 그 아래 catch 로 간다:
```ts
    await v2Fetch('/api/v2/operations/access-logs/client-events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return true;
```
- payload 를 만드는 줄(kind·screen·ids·count·q), 10분 중복 제거, sanitizeIds, :99 토스트 문구, :100 `return false` 는 바꾸지 않는다. 함수 이름·인자·export 는 그대로.

### §5 비컨 시험 흉내 대상 — `src/lib/audit/accessBeacon.test.ts`

- :3 `import { apiFetch } from '@/lib/apiClient';` → `import { v2Fetch } from '@/lib/v2/client';`
- :7-9 `vi.mock('@/lib/apiClient', () => ({` `apiFetch: vi.fn(),` `}));` → `vi.mock('@/lib/v2/client', () => ({` `v2Fetch: vi.fn(),` `}));`
- 파일 안 `apiFetch` 이름을 전부 `v2Fetch` 로 바꾼다.
- 성공 흉내 `mockResolvedValueOnce(new Response(null, { status: 204 }))`·`mockResolvedValue(new Response(null, { status: 204 }))` → `mockResolvedValueOnce(undefined)`·`mockResolvedValue(undefined)`.
- 실패 흉내 `mockResolvedValueOnce(new Response(null, { status: 500 }))`(:40, :73, :114) → `mockRejectedValueOnce(new Error('500'))`. v2Fetch 는 실패 응답을 throw 한다.
- it 이름 5개와 expect 단언(호출 횟수·true/false·토스트 횟수·body 파싱)은 한 글자도 바꾸지 않는다.
- 마지막 it('5. ...') 이 끝나는 `});` 바로 뒤(같은 describe 안)에 it 하나를 더한다:
```ts
    it('6. PGR146 기록은 v2 경로로 보낸다', async () => {
      vi.mocked(v2Fetch).mockResolvedValueOnce(undefined);
      await logPiiDownload('dl.staff', { ids: ['a1'] });
      expect(vi.mocked(v2Fetch).mock.calls[0][0]).toBe('/api/v2/operations/access-logs/client-events');
    });
```
- 이 파일 상단의 accessBeacon import 줄에 logPiiDownload 가 없으면 그 줄에 더한다.

### §6 커밋·보고서

git commit -m "PGR146-ACCLOG: 개인정보 접근 기록을 v2(PG access_log)로, 새 빌드에서 막힌 다운로드 11곳 해제"

- `git add` 는 owns 의 코드·시험·마이그레이션 파일 5개만. REPORT.md 에 verify 출력 마지막 40줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§6 의 변경, 커밋 1개, REPORT.md 작성.

## 금지

- 옛 라우트 src/app/api/audit/access/route.ts:1 과 그 시험 src/app/api/audit/access/route.test.ts:1 을 바꾸거나 지우지 마라(옛 빌드가 쓴다).
- db/migrations/0049_access_log_download.sql:1 과 그 이전 마이그레이션을 바꾸지 마라. 이미 적용된 마이그레이션 수정 금지.
- app.access_log 의 append-only 트리거(db/migrations/0001_init.sql:4274)·RLS(:3896)를 끄거나 바꾸지 마라.
- 비컨 호출부 15곳(owns_source 의 파일:줄)과 src/lib/audit/accessLogScope.ts:1 을 바꾸지 마라.
- 라우트에 action·resourceType 을 넣지 마라(넣으면 권한 없는 직원의 다운로드가 다시 막힌다).
- accessBeacon.test.ts 의 기존 단언을 지우거나 바꾸지 마라. skip·todo·시간 제한(120_000) 변경 금지.
- `--no-verify` 금지, 백그라운드 실행 금지.
