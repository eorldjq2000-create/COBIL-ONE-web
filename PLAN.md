---
intent: "PGR168-DBFIX: 운영 Supabase 적용(PRODDB1)에서 찾은 결함 수정 — Realtime 정책 시험이 app USAGE 를 줘서 실제 조건을 가리던 것, 실행기 Windows 진입 판정 실패·SQLSTATE 유실, pgcrypto 가 extensions 스키마인 Supabase 에서 0002 실패, 새 형식 secret 키를 Authorization 헤더에도 보냄"
risk: high
base: "134dd3c1"
owns:
  - db/migrations/0075_realtime_policy_compat.sql
  - scripts/db/migrate.mjs
  - scripts/db/compat-prep.mjs
  - src/server/realtime/broadcast.ts
  - tests/pg/w4_realtime_channel_policy.test.ts
  - tests/pg/pgr2d_signal.test.ts
  - tests/pg/pgr168_migrate_compat.test.ts
  - tests/pg/pgr168_realtime_usage.test.ts
  - REPORT_PGR168-DBFIX.md
owns_source: "클로드 조사(운영 DB 실측 + lane/pgr168-dbfix 134dd3c1). Realtime 정책은 0041_realtime_channel_policy.sql:48-58 하나이고 이를 시험하는 것은 w4_realtime_channel_policy.test.ts 뿐. 실행기는 scripts/db/migrate.mjs 하나이고 이를 import 하는 시험은 migrate.test.ts·migrate_checksum_eol.test.ts·cx1_migrate_lock.test.ts(읽기만, 고치지 않음). pgcrypto 함수를 SQL 에서 쓰는 곳은 0001_init.sql:39-40 uuidv7 과 0002_hardening.sql:11 grant 뿐(grep 확인, 서버 TS 는 내장 crypto 모듈). broadcast 헤더는 src/server/realtime/broadcast.ts:42-43, 단언은 tests/pg/pgr2d_signal.test.ts:89-90."
tests_checked:
  - "migrate.test.ts:28-39 '빈 DB 적용 성공' 은 schema_migrations 행 수 = appliedCount 만 본다 — 0075 추가로 숫자가 늘어도 통과해야 한다. :49-60 체크섬 불일치 /checksum/i 는 110행과 무관한 85-95행 경로라 그대로 통과."
  - "w4_realtime_channel_policy.test.ts (a)~(e) 단언은 그대로 두고 준비 단계 42행만 지운다(운영처럼 USAGE 없는 상태에서 (d) 가 통과해야 한다). 2차에서 0075 손 실행 두 줄은 뺀다."
  - "pgr2d_signal.test.ts:89 만 사양 변경으로 바뀐다(§6)."
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pgr168_migrate_compat.test.ts tests/pg/w4_realtime_channel_policy.test.ts tests/pg/pgr2d_signal.test.ts tests/pg/migrate.test.ts tests/pg/migrate_checksum_eol.test.ts tests/pg/cx1_migrate_lock.test.ts && npx tsc --noEmit && node scripts/harness/line-guard.mjs && node scripts/harness/secret-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 2
prior_failure:
  - "1차: 계약 배경 1(0041 정책이 app USAGE 없으면 42501)이 틀렸다 — 시험 (g)가 USAGE 없이도 0041 정책 조회 성공을 보였다(저장된 정책은 함수를 OID 로 묶어 실행 때 스키마 USAGE 를 다시 보지 않는다). 그래서 0075 의 Realtime 래퍼 (3) 블록을 통째로 뺀다"
open:
  - none
---

# PGR168-DBFIX 계약

## ★ 2차(attempt 2) — 지금 할 일은 이 절뿐이다
작업 트리에 1차 구현(§1~§8)이 커밋되지 않은 채 남아 있다. **그대로 두고** 아래만 바꾼 뒤 §9 대로 커밋한다.
1. `db/migrations/0075_realtime_policy_compat.sql`: 맨 위 주석 셋째 줄 `-- (3) Realtime 비공개 채널 정책이 …` 한 줄과, `-- (3) Realtime(Supabase)이 있을 때만.` 주석부터 파일 끝 `end $$;` 까지의 (3) 블록 전체를 지운다. 남는 것은 (1) uuidv7 재정의와 (2) pgcrypto 이동 두 블록뿐이다. 파일 첫 줄 주석은 `-- PGR168-DBFIX: (1) uuidv7 의 pgcrypto 의존 제거 (2) Supabase 에서 pgcrypto 를 extensions 로 되돌림` 로 둔다.
2. `tests/pg/pgr168_realtime_usage.test.ts` 파일을 지운다(아직 커밋된 적 없는 새 파일).
3. `tests/pg/w4_realtime_channel_policy.test.ts`: 1차에서 0041 적용 줄 `    await client.query(sql);` 바로 아래에 넣은 두 줄(`const compatSql = …0075…` 와 `await client.query(compatSql);`)을 지운다. 42행 `grant usage on schema app to authenticated;` 삭제는 그대로 둔다. 그리고 (e) 시험(`it('(e) 정책 동작: authenticated 역할로 INSERT 시 권한 오류 발생'`) 블록이 끝나는 `  });` 바로 아래에 새 시험 하나를 넣는다:
```ts
  it('(f) authenticated 는 app 스키마 USAGE 없이 정책으로만 조회한다(저장된 정책은 OID 로 묶임)', async () => {
    const { rows } = await client.query(`select has_schema_privilege('authenticated', 'app', 'USAGE') as u`);
    expect(rows[0].u).toBe(false);
  });
```
   (a)~(e) 단언은 하나도 바꾸지 않는다. (d) 가 USAGE 없이 1건을 보는 것이 이번 회귀 시험이다.
4. `REPORT_PGR168-DBFIX.md`: Realtime 절을 "0041 정책은 USAGE 없이 동작(1차 (g) 실측) — 래퍼 불필요, 0075 에서 뺌" 으로 고치고, 아래 verify 명령 결과(통과·실패 수 그대로)를 적는다.
5. 아래 본문 중 **§1 전체, §2 SQL 의 (3) 블록, §6 의 0075 두 줄, 금지 절의 '래퍼 함수' 줄은 무효**다(1차 기록으로만 남긴다). §3·§4·§5·§6(pgr2d 단언)·§7 은 이미 구현됐으니 다시 손대지 않는다.

원인 조사는 끝났다(클로드, 운영 DB 실측 + 저장소 대조). 아래에 적힌 그대로만 고친다.
이미 적용된 마이그레이션 0001~0074 는 한 글자도 바꾸지 않는다(운영 DB 에 체크섬이 기록돼 있다).
마이그레이션 번호는 **0075 하나만** 쓴다(0076·0077 은 다른 레인 몫).

## 배경(사실, 확인됨)
1. 운영 Supabase 에서 `has_schema_privilege('authenticated','app','USAGE')` 는 false 다. `db/migrations/0041_realtime_channel_policy.sql:56` 정책이 `app.realtime_can_read_company_topic(...)` 를 부르므로 Realtime 비공개 채널 권한 검사가 `42501 permission denied for schema app` 로 실패한다. 시험이 못 잡은 이유: `tests/pg/w4_realtime_channel_policy.test.ts:42` 가 준비 단계에서 `grant usage on schema app to authenticated;` 를 직접 줘서 결함을 가렸다. 또 0041:39 가 `app.realtime_can_read_company_topic(text, uuid)` 실행권을 authenticated 에 줬는데, 이 함수는 사용자 id 를 인자로 받으므로 app USAGE 가 생기면 남의 소속을 물어볼 수 있다 — 그래서 app USAGE 를 주는 방식은 금지하고 인자 없는 래퍼를 쓴다.
2. `scripts/db/migrate.mjs:148` 의 `path.resolve(new URL(import.meta.url).pathname)` 은 Windows 에서 `A:\A:\…` 가 되어 `node scripts/db/migrate.mjs` 가 아무것도 안 하고 exit 0 으로 끝난다.
3. `scripts/db/migrate.mjs:110` 이 `err.message` 만 새 Error 에 담아 SQLSTATE(`err.code`)가 사라진다.
4. Supabase 는 pgcrypto 를 `extensions` 스키마에 미리 설치한다. `0001_init.sql:39-40`(uuidv7 안의 `public.gen_random_bytes`)·`0002_hardening.sql:11`(grant)·`0030_sec_hardening.sql:17-19`(uuidv7 search_path 에 public)이 public 에 있다고 가정해서, 새 Supabase 환경에서는 0002 가 42883 으로 실패한다. 운영은 클로드가 손으로 `alter extension pgcrypto set schema public` 을 해서 통과시켰고, 지금 advisor 가 `extension_in_public` 을 경고한다. SQL 에서 pgcrypto 를 쓰는 곳은 uuidv7 하나뿐이다(grep 확인).
5. Supabase 의 postgres 는 슈퍼유저가 아니고 `createrole_self_grant` 가 빈 값이라, 스스로 만든 역할에 ADMIN 만 받고 SET/INHERIT 가 없다. 그래서 `0001_init.sql:24` `alter schema app owner to cobil_owner` 이후 작업이 실패한다. 운영은 클로드가 손으로 `create role cobil_owner nologin` + `grant cobil_owner to postgres with inherit true, set true` 를 먼저 해서 통과시켰다.
6. 레거시 anon/service_role 키는 11-21 폐기됐다. 앞으로 `SUPABASE_SERVICE_ROLE_KEY`(src/server/realtime/dispatch.ts:35)에는 새 형식 `sb_secret_…` 키가 들어간다. Supabase 공식 문서: 새 형식 키는 JWT 가 아니므로 `apikey` 헤더로만 보내고 `Authorization: Bearer` 에 넣지 않는다. `src/server/realtime/broadcast.ts:43` 이 Authorization 에도 넣는다.

## 할 일 (순서대로)

### 1. 실패하는 시험 먼저 — 새 파일 `tests/pg/pgr168_realtime_usage.test.ts` (199줄 이하)
`tests/pg/w4_realtime_channel_policy.test.ts` 1~62행의 준비 방식을 그대로 따른다(`initTestDb('pgr168_realtime_usage')`, 가짜 `realtime.messages`·`realtime.topic()`·`auth.uid()`·`authenticated` 역할, 36~41행과 같은 grant 들, 메시지 3건 삽입). **단, `grant usage on schema app to authenticated` 는 절대 넣지 않는다.** 준비 끝에 0041 파일, 그다음 0075 파일을 `fs.readFileSync(path.resolve(process.cwd(), 'db/migrations/…'))` 로 읽어 차례로 `client.query` 한다. 시험 이름과 단언:
- `(f) authenticated 는 app 스키마 USAGE 가 없다` — `select has_schema_privilege('authenticated','app','USAGE') as u` → `expect(rows[0].u).toBe(false)`.
- `(g) 0041 정책만 있으면 authenticated 조회가 42501 로 실패한다(운영 결함 재현)` — `BEGIN` → 0041 파일 SQL 다시 실행(옛 정책으로 되돌림) → `SET LOCAL ROLE authenticated` → `select set_config('request.jwt.claim.sub', $1, true), set_config('realtime.topic', $2, true)` (본인 사용자 id, `'company:' + 본인 회사 id`) → `SELECT topic FROM realtime.messages` 가 던진 오류의 `code` 가 `'42501'` → `ROLLBACK`. (try/catch 로 잡아 `expect(code).toBe('42501')`; 오류가 안 나면 code 가 undefined 라 실패한다.)
- `(h) 0075 정책이면 app USAGE 없이 본인 회사 broadcast 1건만 보인다` — w4 파일 135~150행 (d) 와 같은 절차·단언(`toHaveLength(1)`, topic·extension 일치).
- `(i) 다른 회사 토픽이면 0건` — (h) 절차에서 `realtime.topic` 을 다른 회사 토픽으로 → `toHaveLength(0)`.
- `(j) 래퍼 함수 속성과 실행권` — `select p.prosecdef, p.proconfig, n.nspname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname='can_read_current_topic'` → 1행, `nspname` `'cobil_realtime'`, `prosecdef` `true`, `proconfig` 에 `'search_path=pg_catalog, app, pg_temp'` 포함. `has_function_privilege('authenticated','cobil_realtime.can_read_current_topic()','EXECUTE')` → `true`. `has_function_privilege('authenticated','app.realtime_can_read_company_topic(text, uuid)','EXECUTE')` → `false`.

### 2. 새 마이그레이션 `db/migrations/0075_realtime_policy_compat.sql` — 아래 내용 그대로
```sql
-- 0075_realtime_policy_compat.sql
-- PGR168-DBFIX: (1) uuidv7 의 pgcrypto 의존 제거 (2) Supabase 에서 pgcrypto 를 extensions 로 되돌림
-- (3) Realtime 비공개 채널 정책이 authenticated 에 app 스키마 USAGE 없이 동작하도록 전용 스키마 래퍼 사용

-- (1) 난수를 pg_catalog.gen_random_uuid()(PG13+ 내장)에서 얻는다. 속성은 0002·0030 과 같게 명시(create or replace 는 생략한 SET 절을 지운다).
create or replace function app.uuidv7()
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, app
as $$
declare
  ts_hex text;
  rb bytea;
  r text;
begin
  ts_hex := lpad(to_hex(floor(extract(epoch from clock_timestamp()) * 1000)::bigint), 12, '0');
  rb := uuid_send(gen_random_uuid());
  r := encode(rb, 'hex');
  -- r 의 1~3번째·18~32번째 글자와 2번 바이트는 v4 의 버전·변형 비트와 겹치지 않는 순수 난수다.
  return (ts_hex || '7' || substr(r, 1, 3) || substr('89ab', (get_byte(rb, 2) % 4) + 1, 1) || substr(r, 18, 15))::uuid;
end;
$$;

-- (2) Supabase(extensions 스키마가 있는 곳)에서만 pgcrypto 를 표준 위치로 되돌린다. 순수 Postgres 는 그대로.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions')
     and exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
                 where e.extname = 'pgcrypto' and n.nspname = 'public') then
    alter extension pgcrypto set schema extensions;
  end if;
end $$;

-- (3) Realtime(Supabase)이 있을 때만. 래퍼는 호출자 자신(auth.uid())과 현재 토픽만 판정한다(인자 없음).
do $$
begin
  if to_regclass('realtime.messages') is not null
     and to_regprocedure('realtime.topic()') is not null
     and to_regprocedure('auth.uid()') is not null
     and exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create schema if not exists cobil_realtime';
    execute 'revoke all on schema cobil_realtime from public';
    execute $f$
      create or replace function cobil_realtime.can_read_current_topic()
      returns boolean
      language sql
      stable
      security definer
      set search_path = pg_catalog, app, pg_temp
      as $body$
        select app.realtime_can_read_company_topic((select realtime.topic()), (select auth.uid()))
      $body$
    $f$;
    execute 'revoke all on function cobil_realtime.can_read_current_topic() from public';
    execute 'grant usage on schema cobil_realtime to authenticated';
    execute 'grant execute on function cobil_realtime.can_read_current_topic() to authenticated';
    execute 'revoke execute on function app.realtime_can_read_company_topic(text, uuid) from authenticated';
    execute 'drop policy if exists company_members_read_broadcast on realtime.messages';
    execute $p$
      create policy company_members_read_broadcast on realtime.messages
        for select
        to authenticated
        using (
          realtime.messages.extension = 'broadcast'
          and realtime.messages.topic = (select realtime.topic())
          and (select cobil_realtime.can_read_current_topic())
        )
    $p$;
  end if;
end $$;
```

### 3. 새 파일 `scripts/db/compat-prep.mjs` — 아래 내용 그대로
```js
// PGR168-DBFIX: Supabase(비슈퍼유저 postgres, pgcrypto 가 extensions 스키마)에서 0001·0002 를 통과시키는 준비 단계.
// 0075 가 끝나면 pgcrypto 는 다시 extensions 로 돌아간다.
export async function prepareCompat(client, { pending, ownerRole = 'cobil_owner' }) {
  const su = (await client.query('select rolsuper from pg_roles where rolname = current_user')).rows[0]?.rolsuper === true;
  if (pending.includes('0002_hardening.sql')) {
    const r = await client.query(`select n.nspname as schema, to_regprocedure('public.gen_random_bytes(integer)') is not null as has_public
      from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pgcrypto'`);
    const row = r.rows[0];
    if (row && row.schema !== 'public' && !row.has_public) {
      await client.query('alter extension pgcrypto set schema public');
    }
  }
  if (!su && pending.includes('0001_init.sql')) {
    const ident = client.escapeIdentifier(ownerRole);
    const exists = (await client.query('select 1 from pg_roles where rolname = $1', [ownerRole])).rowCount === 1;
    if (!exists) await client.query(`create role ${ident} nologin`);
    const m = (await client.query(
      `select pg_has_role(current_user, $1, 'SET') as can_set, pg_has_role(current_user, $1, 'USAGE') as can_use`,
      [ownerRole],
    )).rows[0];
    if (!m.can_set || !m.can_use) await client.query(`grant ${ident} to current_user with inherit true, set true`);
  }
  return { superuser: su };
}
```

### 4. `scripts/db/migrate.mjs` 수정 4곳(이 밖은 건드리지 않는다)
- 4행 `import pg from 'pg';` 바로 아래에 두 줄 추가:
  `import { fileURLToPath } from 'node:url';`
  `import { prepareCompat } from './compat-prep.mjs';`
- 함수 `migrate` 안 75행 `    const applied = [];` 바로 위에 두 줄 추가(들여쓰기 4칸, `existing` 은 61행의 Map):
  `    const pending = files.filter((f) => !existing.has(f));`
  `    if (pending.length > 0) await prepareCompat(client, { pending });`
- 함수 `migrate` 안 110행 `        throw new Error(\`Failed to apply migration ${file}: ${err.message}\`);` 한 줄을 아래 네 줄로 바꾼다(메시지 문자열은 그대로):
  `        const wrapped = new Error(\`Failed to apply migration ${file}: ${err.message}\`, { cause: err });`
  `        wrapped.code = err.code;`
  `        wrapped.file = file;`
  `        throw wrapped;`
- 파일 끝 CLI 블록 148행 `if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {` 를 `if (isMainModule(process.argv[1], import.meta.url)) {` 로 바꾸고, 그 줄 바로 위에 아래 함수를 넣는다:
```js
export function isMainModule(argv1, metaUrl, windows = process.platform === 'win32') {
  if (!argv1) return false;
  const p = windows ? path.win32 : path.posix;
  const norm = (s) => (windows ? p.resolve(s).toLowerCase() : p.resolve(s));
  return norm(argv1) === norm(fileURLToPath(metaUrl, { windows }));
}
```

### 5. `src/server/realtime/broadcast.ts` 수정
- 43행 `        Authorization: \`Bearer ${cfg.serviceKey}\`,` 한 줄을 지우고, 그 자리(42행 `apikey: cfg.serviceKey,` 바로 아래)에 주석 한 줄:
  `        // 새 형식 secret 키(sb_secret_)는 JWT 가 아니므로 apikey 헤더로만 보낸다(Supabase 문서). Authorization 금지.`
- 그 밖의 줄은 건드리지 않는다.

### 6. 기존 시험 2곳 수정(허용된 단언 변경은 이것뿐)
- `tests/pg/pgr2d_signal.test.ts:89` `expect(req.headers['authorization']).toBe('Bearer test-supabase-key');` → `expect(req.headers['authorization']).toBeUndefined();` (사양 변경 — §5. 90행 apikey 단언은 그대로).
- `tests/pg/w4_realtime_channel_policy.test.ts:42` `      grant usage on schema app to authenticated;` 한 줄 삭제(결함을 가리던 준비 단계). 그리고 48행 `    await client.query(sql);`(0041 적용) 바로 아래에 두 줄:
  `    const compatSql = fs.readFileSync(path.resolve(process.cwd(), 'db/migrations/0075_realtime_policy_compat.sql'), 'utf8');`
  `    await client.query(compatSql);`
  (a)~(e) 의 단언은 하나도 바꾸지 않는다.

### 7. 새 파일 `tests/pg/pgr168_migrate_compat.test.ts` (199줄 이하)
`tests/pg/cx1_migrate_lock.test.ts` 처럼 `CREATE DATABASE cobil_pgtest_pgr168_<무작위16진>` 을 만들고 afterAll/finally 에서 `DROP DATABASE IF EXISTS … WITH (FORCE)`. `adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' }`(`tests/pg/fixtures/pgr3_0_fixture.ts` 의 `adminConfig` import 가능). `migrate` 호출은 `migrate({ database: db, pgConfig: adminConfig, … })` 형태(migrate.test.ts:28-31 과 같게). 시험 이름과 단언:
- `isMainModule: Windows 경로` — `isMainModule('A:\\lanes\\x\\scripts\\db\\migrate.mjs', 'file:///A:/lanes/x/scripts/db/migrate.mjs', true)` → `true`. 대소문자 다른 `'a:\\lanes\\x\\scripts\\db\\migrate.mjs'` → `true`. 다른 파일 `'A:\\lanes\\x\\scripts\\db\\other.mjs'` → `false`. 그리고 옛 식 `path.win32.resolve(new URL('file:///A:/lanes/x/scripts/db/migrate.mjs').pathname)` 이 `'A:\\lanes\\x\\scripts\\db\\migrate.mjs'` 와 다름(`not.toBe`)을 단언해 옛 결함을 기록.
- `isMainModule: POSIX 경로` — `isMainModule('/repo/scripts/db/migrate.mjs', 'file:///repo/scripts/db/migrate.mjs', false)` → `true`; `isMainModule(undefined, 'file:///repo/x.mjs', false)` → `false`.
- `SQLSTATE 보존` — `fs.mkdtempSync(path.join(os.tmpdir(),'pgr168-'))` 에 `0001_bad.sql` 내용 `selec 1;` 를 쓰고 `migrate({ database: db, pgConfig: adminConfig, migrationsDir: dir })` 가 reject. 잡은 오류: `code` `'42601'`, `file` `'0001_bad.sql'`, `message` 가 `'Failed to apply migration 0001_bad.sql:'` 로 시작, `cause` 가 `Error` 인스턴스. 그 DB 의 `public.schema_migrations` 행 수 0. 끝나면 임시 폴더 `fs.rmSync(dir, { recursive: true, force: true })`.
- `Supabase 형 새 DB: pgcrypto 가 extensions 에 있어도 전체 적용` — 새 DB 에 admin 으로 접속해 `create schema extensions; create extension pgcrypto with schema extensions;` → `await migrate({ database: db, pgConfig: adminConfig })`(기본 `db/migrations`) resolve. 그 뒤: `select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pgcrypto'` 가 `'extensions'`; `public.schema_migrations` 행 수 = `fs.readdirSync('db/migrations').filter(f => f.endsWith('.sql')).length`; `select app.uuidv7()::text as u` 가 `/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/` 에 맞음.
- `uuidv7 속성과 난수` — 같은 DB 에서 `select p.prosrc, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='app' and p.proname='uuidv7'`: `prosrc` 에 `'gen_random_bytes'` 없음, `prosecdef` `true`, `proconfig` 에 `'search_path=pg_catalog, app'` 포함. `select count(distinct u) as n, bool_and(u::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') as ok from (select app.uuidv7() u from generate_series(1,2000)) s` → `Number(n)` 2000, `ok` true. 하나 뽑은 값의 하이픈 뺀 앞 12글자를 `parseInt(…, 16)` 한 값이 `Date.now()` 와 ±10000 안.
- `prepareCompat: 비슈퍼유저는 소유자 역할에 SET·INHERIT 를 스스로 받는다` — admin 으로 `create role pgr168_cr_<hex> login createrole nosuperuser password <무작위16진을 client.escapeLiteral 로>`; 그 역할로 `{ host:'127.0.0.1', port:5432, user:'pgr168_cr_<hex>', password, database:'postgres' }` 에 접속해 `prepareCompat(c, { pending: ['0001_init.sql'], ownerRole: 'pgr168_owner_<hex>' })` 를 **두 번** 호출(두 번째도 오류 없음, 반환 `superuser` false). admin 으로 `select 1 from pg_auth_members where roleid = $1::regrole and member = $2::regrole and set_option and inherit_option` (owner, cr) → 1행 이상. `select rolcanlogin from pg_roles where rolname=$1`(owner) → `false`. finally: 접속 종료 → `drop role if exists <owner>` → `drop role if exists <cr>`.
- `prepareCompat: 슈퍼유저는 역할을 만들지 않는다` — admin 으로 `prepareCompat(admin, { pending: ['0001_init.sql'], ownerRole: 'pgr168_none_<hex>' })` → 반환 `superuser` `true`, `pg_roles` 에 그 이름 0행.

### 8. 보고서 `REPORT_PGR168-DBFIX.md`
바꾼 파일·줄, 새 시험 이름 목록, 아래 명령 결과(통과·실패 수 그대로, 숨기지 말 것):
`npx vitest run -c vitest.pg.config.mts tests/pg/pgr168_migrate_compat.test.ts tests/pg/pgr168_realtime_usage.test.ts tests/pg/w4_realtime_channel_policy.test.ts tests/pg/pgr2d_signal.test.ts tests/pg/migrate.test.ts`

### 9. 커밋(이 계약이 시키는 유일한 커밋)
owns 파일만 add 해서 한 번 커밋(아래 허용 절의 메시지 그대로).

## 허용
- 새 시험 파일 안의 작은 도우미 함수(DB 생성·삭제, 무작위 이름)는 그 파일 안에서 자유롭게 써도 된다.
- 시험에서 `../../scripts/db/migrate.mjs` 의 `migrate`·`isMainModule`, `../../scripts/db/compat-prep.mjs` 의 `prepareCompat` 를 import 한다.
- 커밋 메시지:
git commit -m "fix(db): PGR168-DBFIX 실시간 비공개 채널 권한(0075)·실행기 Windows 진입·SQLSTATE·pgcrypto 호환·secret 키 헤더"

## 금지
- 0001~0074 마이그레이션 파일 수정 금지. 0076 이상 번호 금지.
- `grant usage on schema app to authenticated` 를 마이그레이션·시험 어디에도 넣지 않는다(이번 결함을 가리던 길).
- §6 의 두 곳 말고 기존 단언 삭제·완화·skip 금지. 시험이 새 경로를 안 타게 바꾸는 것 금지.
- 래퍼 함수에 사용자 id·토픽 인자를 받게 만들지 않는다(다른 사용자의 소속을 물어볼 수 있게 된다).
- `public.gen_random_bytes` 호환 래퍼 함수(옛 `scripts/spike/run_migrations.mjs:20-26` 방식) 만들기 금지 — pgcrypto 이동과 uuidv7 재정의로 해결한다.
- owns 밖 파일 수정 금지. `npm install` 금지(node_modules 는 정션).
