---
intent: SEED-1 — 로컬판 기준선 크롤(2026-11-26)에서 로컬 회사의 company_feature_module 행이 0개라 13개 모듈이 403이었다. 사장님 결정(라이선스 하나로 18개 모듈 전부, 첫 회사 생성 때 ON 행 시드)대로 설치기 전용 마이그레이션 경로에서 회사 생성 트리거와 기존 회사 채우기로 18개 ON 행을 넣는다.
risk: medium
manual: contract-v1
owns:
  - ops/local-installer/pgRuntime.mjs
  - ops/local-installer/launcher.mjs
  - ops/local-installer/__tests__/localInstaller.test.mjs
  - tests/e2e/crawl/run-crawl.mjs
  - PLAN.md
  - REPORT_SEED-1.md
owns_source: git ls-files ops/local-installer/pgRuntime.mjs ops/local-installer/launcher.mjs ops/local-installer/__tests__/localInstaller.test.mjs tests/e2e/crawl/run-crawl.mjs
impact_source: grep -rl --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.git --exclude-dir=_prod_batches -e pgRuntime.mjs -e launcher.mjs ops tests scripts src
tests_checked: grep -rl --exclude-dir=node_modules -e launcher.mjs -e pgRuntime.mjs ops/local-installer/__tests__ tests
verify: node --test ops/local-installer/__tests__/localInstaller.test.mjs ops/local-installer/__tests__/installerPackaging.test.mjs tests/e2e/crawl/crawl-lib.test.mjs && npx eslint ops/local-installer/launcher.mjs ops/local-installer/pgRuntime.mjs ops/local-installer/__tests__/localInstaller.test.mjs tests/e2e/crawl/run-crawl.mjs --max-warnings 0
attempt: 1
open:
  - none
---

# SEED-1 — 로컬 설치본 첫 회사 생성 때 18개 모듈 ON 행 시드

이 계약은 owns 에 적은 코드·시험 파일 4개와 REPORT_SEED-1.md 만 고친다. 앱 코드(`src/**`)와 `db/migrations/**` 는 한 줄도 고치지 않는다.
BOM 없이 UTF-8로 쓰고, 한글은 파일 편집 도구로 넣는다(셸 echo 금지). 기존 시험 이름·단언은 그대로 둔다. localInstaller.test.mjs 에 시험 2개를 더한다(5개 → 7개).

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저 — ops/local-installer/__tests__/localInstaller.test.mjs
1-1. ops/local-installer/__tests__/localInstaller.test.mjs:16 `} from '../updater.mjs';` 바로 아래 줄에 아래 한 줄을 넣는다.
```js
import * as pgRuntime from '../pgRuntime.mjs';
```
1-2. 파일 마지막 시험 `test('checkForUpdate, isAllowedUpdateUrl, and swapWithRollback enforce update safety', async () => {` 블록이 끝나는 파일 맨 끝에 빈 줄 하나를 두고, 그 뒤에 아래를 글자 그대로 붙인다.
```js
const repoRoot = path.resolve(import.meta.dirname, '../../..');
const seedSql = pgRuntime.LOCAL_MODULE_SEED_SQL ?? '';

test('LOCAL_MODULE_SEED_SQL 은 catalog.ts 18개 모듈을 ON 으로 시드하고 이미 있으면 건너뛴다', () => {
  const catalog = fs.readFileSync(path.join(repoRoot, 'src/server/modules/catalog.ts'), 'utf8');
  const ids = [...catalog.matchAll(/^    id: '([A-Z]+)',\r?$/gm)].map((m) => m[1]);
  assert.equal(ids.length, 18);
  assert.ok(seedSql.includes(`array[${ids.map((id) => `'${id}'`).join(',')}]`), '18개 모듈 배열이 catalog.ts 순서와 다름');
  assert.equal((seedSql.match(/on conflict \(company_id, module_id\) do nothing/g) || []).length, 2, '이미 있는 행 건너뛰기 2곳(트리거·기존 회사) 아님');
  assert.ok(seedSql.includes('after insert on app.company for each row execute function app.local_seed_all_modules()'), '회사 생성 트리거 없음');
  assert.ok(seedSql.includes("true, 'ON'"), 'enabled true·access_mode ON 아님');
  assert.ok(!/do update/i.test(seedSql), '기존 행을 덮어씀');
});

test('설치기 두 마이그레이션 경로가 LOCAL_MODULE_SEED_SQL 을 실행하고 SaaS 마이그레이션에는 없다', () => {
  const launcher = fs.readFileSync(path.join(repoRoot, 'ops/local-installer/launcher.mjs'), 'utf8');
  const pg = fs.readFileSync(path.join(repoRoot, 'ops/local-installer/pgRuntime.mjs'), 'utf8');
  assert.ok(launcher.includes('    await client.query(LOCAL_MODULE_SEED_SQL);'), 'launcher applyMigrations 에서 시드 실행 없음');
  assert.ok(pg.includes('sql: LOCAL_MODULE_SEED_SQL'), 'applyMigrationsWithPsql 에서 시드 실행 없음');
  const migDir = path.join(repoRoot, 'db/migrations');
  const leaked = fs.readdirSync(migDir).filter((f) => fs.readFileSync(path.join(migDir, f), 'utf8').includes('local_seed_all_modules'));
  assert.deepEqual(leaked, [], 'SaaS 마이그레이션에 로컬 시드가 들어감');
  assert.ok(!fs.readFileSync(path.join(repoRoot, 'scripts/db/migrate.mjs'), 'utf8').includes('local_seed_all_modules'), 'SaaS migrate.mjs 에 로컬 시드가 들어감');
});
```

### 2. ops/local-installer/pgRuntime.mjs:6 — 시드 SQL 상수
ops/local-installer/pgRuntime.mjs:6 `const sleep = (ms) => new Promise((r) => setTimeout(r, ms));` 바로 아래에 빈 줄 하나를 두고, 그 뒤에 아래를 글자 그대로 넣는다.
```js
// 로컬 설치본 전용: 첫 회사 생성 때 18개 모듈 ON 행 시드(사장님 결정 O7). SaaS 마이그레이션(db/migrations·scripts/db/migrate.mjs)에는 넣지 않는다.
export const LOCAL_MODULE_SEED_SQL = `
create or replace function app.local_seed_all_modules() returns trigger language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
begin
  insert into app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at)
  select new.id, m, true, 'ON', clock_timestamp()
  from unnest(array['C','I','S','P','L','T','N','Q','F','H','A','G','U','B','D','Z','X','AD']) m
  on conflict (company_id, module_id) do nothing;
  return new;
end $$;
revoke all on function app.local_seed_all_modules() from public;
drop trigger if exists local_seed_all_modules on app.company;
create trigger local_seed_all_modules after insert on app.company for each row execute function app.local_seed_all_modules();
insert into app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at)
select c.id, m, true, 'ON', clock_timestamp()
from app.company c
cross join unnest(array['C','I','S','P','L','T','N','Q','F','H','A','G','U','B','D','Z','X','AD']) m
on conflict (company_id, module_id) do nothing;
`;
```

### 3. ops/local-installer/pgRuntime.mjs:145 applyMigrationsWithPsql — 시드 실행
ops/local-installer/pgRuntime.mjs:145 `  if (appUser && appPass) {` 바로 위에 아래 한 줄을 넣는다. 위치는 마이그레이션 for 문이 끝난 뒤, 역할 만들기 앞이다.
```js
  runPsql({ psqlPath, host, port, user: 'postgres', password: adminPass, dbName, sql: LOCAL_MODULE_SEED_SQL });
```

### 4. ops/local-installer/launcher.mjs — import 와 applyMigrations 시드 실행
4-1. ops/local-installer/launcher.mjs:14 `  ensurePortablePostgres,` 바로 아래에 `  LOCAL_MODULE_SEED_SQL,` 한 줄을 넣는다.
4-2. ops/local-installer/launcher.mjs:53 `  } finally {` 바로 위에 아래 한 줄을 넣는다. 위치는 for 문이 끝난 뒤, try 블록 안이다.
```js
    await client.query(LOCAL_MODULE_SEED_SQL);
```

| 상황 | 기대 결과 |
|---|---|
| 새 설치(회사 없음) → 온보딩으로 회사 생성 | 트리거가 ON 행 18개를 넣는다 |
| 업그레이드 설치(회사 있음, 행 0개) → 기동 | 기존 회사 채우기 insert 로 ON 행 18개가 생긴다 |
| 이미 행이 있는 모듈(예: 사용자가 끈 모듈) | on conflict do nothing 이라 바뀌지 않는다 |
| 매 기동 반복 실행 | create or replace·drop if exists 라 오류가 없다 |

### 5. tests/e2e/crawl/run-crawl.mjs — 시드 결과 기록
5-1. tests/e2e/crawl/run-crawl.mjs:48 `  const seed = { grantAllTrigger: trig.rows[0].n, companyId: null, modules: [] };` 를 아래 두 줄로 바꾼다.
```js
  const localTrig = await adminClient.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'local_seed_all_modules'");
  const seed = { grantAllTrigger: trig.rows[0].n, localSeedTrigger: localTrig.rows[0].n, companyId: null, modules: [] };
```
5-2. tests/e2e/crawl/run-crawl.mjs:112 `  seed.modules = (await adminClient.query('SELECT * FROM app.company_feature_module WHERE company_id = $1 ORDER BY module_id', [seed.companyId])).rows;` 바로 아래에 아래 세 줄을 넣는다.
```js
  const fRes = await fetch(`${baseUrl}/api/v2/me/flags`, { headers: { authorization: `Bearer ${token}`, 'x-company-id': seed.companyId } });
  seed.flagsStatus = fRes.status;
  seed.flagModules = fRes.ok ? (await fRes.json()).modules : null;
```

### 6. REPORT_SEED-1.md 를 만들고 verify 를 포그라운드로 돌린다
REPORT_SEED-1.md 에 바꾼 파일 4개, 파일마다 줄 수(`wc -l`), verify 결과 마지막 10줄을 적는다. verify 가 exit 0(node:test 23개 통과)이어야 커밋한다.
`git add ops/local-installer/pgRuntime.mjs ops/local-installer/launcher.mjs ops/local-installer/__tests__/localInstaller.test.mjs tests/e2e/crawl/run-crawl.mjs PLAN.md REPORT_SEED-1.md`
git commit -m "SEED-1: 로컬 설치본 첫 회사 생성 때 18개 모듈 ON 행 시드(설치기 전용 트리거·기존 회사 채우기)"

## 허용
- REPORT_SEED-1.md 를 새로 만드는 것.
- 위 블록을 넣으며 들여쓰기를 주변 코드에 맞추는 것. SQL 문자열 안의 글자는 바꾸지 않는다.

## 금지
- owns 밖 파일은 고치지 않는다. 특히 `db/migrations/**`, `scripts/db/migrate.mjs:127`, `src/server/billing/payments/effects.ts`, `src/server/modules/readModules.ts`, `src/server/onboarding/service.ts`, `ops/local-installer/build-windows-installer.ps1`, `ops/local-installer/cobil-one.iss`, `ops/local-installer/CobilOneLauncher.cs`, `ops/local-installer/obfuscate-stage.mjs`, `ops/local-installer/__tests__/installerPackaging.test.mjs`, `tests/e2e/crawl/crawl-lib.test.mjs`, `package-lock.json`.
- 새 파일(별도 .sql 등)을 만들지 않는다. 시드 SQL 은 pgRuntime.mjs 상수 하나로만 둔다.
- SQL 의 `on conflict ... do nothing` 을 `do update` 로 바꾸지 않는다. 18개 배열에서 모듈을 빼거나 순서를 바꾸지 않는다.
- 기존 시험(localInstaller.test.mjs 시험 5개, installerPackaging.test.mjs, crawl-lib.test.mjs)의 이름을 바꾸거나 단언을 삭제·완화·skip 하지 않는다. 새 시험 2개의 단언도 구현에 맞춰 바꾸지 않는다.
- 시험을 감지해 분기하지 않는다(`process.env.NODE_TEST`·스택 검사).
- 크롤·개발 서버·next build·DB 를 띄우지 않는다.
