---
intent: "PGR170-CADM1: 실운영 전 조건 — 관리자 앱 전용 로그인 역할 cobil_operator(cobil_admin 상속)와 백업 전용 읽기 역할 cobil_backup(pg_read_all_data + RLS 우회, 쓰기 없음)을 마이그레이션 0077 로 만들고, 운영(NODE_ENV=production)에서 PG_OPERATOR_URL 계정이 cobil_operator 가 아니면 관리자 풀이 시작하지 않게 한다"
risk: high
base: "134dd3c1"
owns:
  - db/migrations/0077_operator_backup_roles.sql
  - tests/pg/pgr170_operator_backup_roles.test.ts
  - src/server/db/adminPool.ts
  - src/server/db/adminPool.test.ts
  - REPORT_PGR170-CADM1.md
owns_source: "클로드 확인(레인 lane/pgr170-cadm, 기준 134dd3c1, 11-21). 운영 카탈로그 읽기 조회 결과: cobil_admin 은 NOLOGIN, 소속 멤버는 postgres 하나. 운영자 보안 정의 함수 14개 전부 cobil_app 실행 불가·cobil_admin 실행 가능, PUBLIC 실행이 열린 app 함수 0개 — 권한 회수는 0042_operator_role_split.sql 로 이미 끝났고 이 계약은 회수를 다시 하지 않는다. 운영 postgres 는 rolcreaterole·rolbypassrls·rolreplication 이 참이고 pg_read_all_data 에 admin_option 이 있다(슈퍼유저 아님 — ALTER ROLE 에 SUPERUSER·NOSUPERUSER·REPLICATION·NOREPLICATION 낱말을 쓰면 운영에서 실패한다). 운영 DATABASE_URL 은 cobil_app 계정이라 백업(pg_dump)에 쓸 수 없다 — 그래서 cobil_backup 을 만든다. 관리자 풀 호출부는 apps/admin/src/server/operatorAuth.ts:98, operatorAudit.ts:31, platformSettings.ts:32·64, refunds.ts:34·80, refundReconcile.ts:25, apps/admin/src/lib/auth/operatorProfile.ts:12·32, apps/admin/src/app/api/admin/audit-log/route.ts:22·94, apps/admin/src/app/api/v2/operator/context/route.ts:20 — 전부 cobil_admin 이 실행할 수 있는 보안 정의 함수만 부른다(직접 표 조회 0건). 이 호출부는 바꾸지 않는다. 로컬 PG 18.6 임시 DB 에서 아래 §1 마이그레이션 원문과 §2 시험의 쿼리를 미리 돌려 기대값을 확인했다(cobil_operator 실행 가능 app 함수 17개, cobil_operator 직접 표 권한 0개, cobil_backup 읽기 불가 표 0개·쓰기 가능 표 0개, app 표 301개)."
tests_checked:
  - "src/server/db/adminPool.test.ts — it 4개. (g)·(i)·(j) 는 그대로 통과해야 한다. (h)(:47-57)는 운영 계정 이름이 cobil_admin 인 주소를 쓰는데 cobil_admin 은 NOLOGIN 이라 실제로 접속할 수 없는 값이다. §3 원문대로 주소의 계정만 cobil_operator 로 바꾸고 단언(Pool 생성자 인자 = 그 주소, max 10)은 그대로 둔다"
  - "tests/pg/w4_cadm_role_split.test.ts — 바꾸지 않고 그대로 통과해야 한다(cobil_admin NOLOGIN·무특권·표 권한 없음·0042 재실행)"
  - "apps/admin 아래 시험은 src/server/db/adminPool 을 vi.mock 으로 바꿔 끼워서 이 계약의 영향이 없다(grep 'vi.mock(.*adminPool' 5건). 바꾸지 않는다"
verify: npx vitest run src/server/db/adminPool.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr170_operator_backup_roles.test.ts tests/pg/w4_cadm_role_split.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR170-CADM1 — 관리자 앱 로그인 역할·백업 읽기 역할

## 할 일

### §0 실패하는 시험 먼저
§2 의 새 시험 파일과 §3 의 adminPool.test.ts 변경을 먼저 만든다. §1·§4 전에 `npx vitest run src/server/db/adminPool.test.ts` 와 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr170_operator_backup_roles.test.ts` 를 한 번씩 돌려 실패를 확인하고 REPORT 에 실패한 it 이름을 적는다. adminPool 은 (k)·(l)·(n)·(o) 가, PG 시험은 0077 파일이 없어 (k) 를 포함한 대부분이 실패하는 것이 정상이다.

### §1 새 파일 db/migrations/0077_operator_backup_roles.sql
아래 원문 그대로 만든다(한 글자도 바꾸지 않는다).

```sql
-- PGR170-CADM1: 관리자 앱 로그인 역할(cobil_operator)과 백업 읽기 역할(cobil_backup).
-- 비밀번호는 이 파일에 두지 않는다. 적용한 뒤 운영자가 각 역할에 SCRAM 검증값으로 따로 넣는다.
-- 비밀번호가 들어가기 전에는 두 역할 모두 로그인할 수 없다.
-- 운영 postgres 는 슈퍼유저가 아니므로 ALTER ROLE 에 슈퍼유저·복제 속성 낱말을 쓰지 않는다.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cobil_operator') THEN
    CREATE ROLE cobil_operator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cobil_backup') THEN
    CREATE ROLE cobil_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS INHERIT;
  END IF;
END $$;

-- 이미 있던 역할이어도 속성을 다시 맞춘다.
ALTER ROLE cobil_operator LOGIN NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT;
ALTER ROLE cobil_backup LOGIN NOCREATEDB NOCREATEROLE BYPASSRLS INHERIT;

-- 관리자 앱: 운영자 보안 정의 함수 실행 권한만 cobil_admin 에서 물려받는다. SET ROLE 은 막는다.
GRANT cobil_admin TO cobil_operator WITH INHERIT TRUE, SET FALSE;

-- 백업(pg_dump): 모든 표·시퀀스 읽기만 물려받는다. 쓰기 권한은 주지 않는다.
GRANT pg_read_all_data TO cobil_backup WITH INHERIT TRUE, SET FALSE;
```

### §2 새 파일 tests/pg/pgr170_operator_backup_roles.test.ts
아래 원문 그대로 만든다(it 이름·단언 그대로).

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './fixtures/seed';
import { setupAuthEnv, seedPlatformOperators } from './fixtures/pgr2a_seed';

const OPERATOR_FUNCS = [
  'app.record_operator_audit(uuid,uuid,text,boolean)',
  'app.record_operator_audit_target(uuid,uuid,text,boolean,text,text,text)',
  'app.operator_company_context(uuid,uuid)',
  'app.operator_audit_search(uuid,timestamp with time zone,uuid,integer,uuid)',
  'app.verify_totp_rate_limit(uuid,bigint)',
  'app.operator_totp_status(uuid,bigint)',
  'app.record_totp_result(uuid,bigint,boolean)',
  'app.complete_operator_mfa(uuid,bigint,uuid,text)',
  'app.operator_mfa_session_time(uuid,uuid)',
  'app.operator_refund_begin(uuid,uuid,text)',
  'app.operator_refund_finish(uuid,text,text,text)',
  'app.operator_refund_mark_checked(uuid)',
  'app.operator_refund_stuck(interval,integer)',
  'app.operator_set_platform_setting(uuid,text,jsonb)',
];

const MEMBERSHIP_SQL = `SELECT m.rolname AS member, r.rolname AS role, am.inherit_option, am.set_option, am.admin_option
  FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
  WHERE m.rolname IN ('cobil_operator', 'cobil_backup') ORDER BY 1, 2`;

const EXPECTED_MEMBERSHIP = [
  { member: 'cobil_backup', role: 'pg_read_all_data', inherit_option: true, set_option: false, admin_option: false },
  { member: 'cobil_operator', role: 'cobil_admin', inherit_option: true, set_option: false, admin_option: false },
];

describe('PGR170-CADM1: 관리자 앱 로그인 역할 cobil_operator · 백업 읽기 역할 cobil_backup', () => {
  const database = `cobil_pgtest_cadm1_${randomBytes(4).toString('hex')}`;
  const config = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let admin: Client;
  let seed: SeedData;
  let operators: Awaited<ReturnType<typeof seedPlatformOperators>>;
  let created = false;

  beforeAll(async () => {
    await setupAuthEnv();
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`CREATE DATABASE ${database}`);
      created = true;
    } finally {
      await cluster.end();
    }
    await migrate({ database, pgConfig: config });
    admin = new Client({ ...config, database });
    await admin.connect();
    seed = await seedTestData(admin);
    operators = await seedPlatformOperators(admin);
  });

  afterAll(async () => {
    await admin?.end();
    if (!created) return;
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`DROP DATABASE ${database} WITH (FORCE)`);
    } finally {
      await cluster.end();
    }
  });

  it('(a) cobil_operator 는 로그인만 되고 다른 특권이 없다', async () => {
    const res = await admin.query(
      `SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication FROM pg_roles WHERE rolname = 'cobil_operator'`,
    );
    expect(res.rows).toEqual([
      { rolcanlogin: true, rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false },
    ]);
  });

  it('(b) cobil_backup 은 로그인·RLS 우회만 있고 다른 특권이 없다', async () => {
    const res = await admin.query(
      `SELECT rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication FROM pg_roles WHERE rolname = 'cobil_backup'`,
    );
    expect(res.rows).toEqual([
      { rolcanlogin: true, rolsuper: false, rolbypassrls: true, rolcreaterole: false, rolcreatedb: false, rolreplication: false },
    ]);
  });

  it('(c) 소속은 cobil_operator→cobil_admin, cobil_backup→pg_read_all_data 하나씩이고 상속만 된다', async () => {
    const res = await admin.query(MEMBERSHIP_SQL);
    expect(res.rows).toEqual(EXPECTED_MEMBERSHIP);
  });

  it('(d) cobil_app 은 운영자·백업 역할 어디에도 소속되지 않는다', async () => {
    const res = await admin.query(
      `SELECT r.rolname FROM pg_auth_members am JOIN pg_roles r ON r.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
       WHERE m.rolname = 'cobil_app' AND r.rolname IN ('cobil_admin', 'cobil_operator', 'cobil_backup', 'pg_read_all_data')`,
    );
    expect(res.rows).toEqual([]);
  });

  it.each(OPERATOR_FUNCS)('(e) %s: cobil_operator 만 실행할 수 있다', async (signature) => {
    const res = await admin.query<{ op: boolean; app: boolean; backup: boolean }>(
      `SELECT
        has_function_privilege('cobil_operator', $1::regprocedure::oid, 'EXECUTE') AS op,
        has_function_privilege('cobil_app', $1::regprocedure::oid, 'EXECUTE') AS app,
        has_function_privilege('cobil_backup', $1::regprocedure::oid, 'EXECUTE') AS backup`,
      [signature],
    );
    expect(res.rows[0]).toEqual({ op: true, app: false, backup: false });
  });

  it('(f) 이름에 operator·totp 가 든 app 보안 정의 함수 중 cobil_app 이 실행할 수 있는 것은 없다', async () => {
    const res = await admin.query(
      `SELECT p.oid::regprocedure::text AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'app' AND p.prosecdef AND (p.proname LIKE '%operator%' OR p.proname LIKE '%totp%')
         AND has_function_privilege('cobil_app', p.oid, 'EXECUTE') ORDER BY 1`,
    );
    expect(res.rows).toEqual([]);
  });

  it('(g) cobil_operator 는 app 표·뷰를 직접 읽거나 쓸 수 없다', async () => {
    const res = await admin.query(
      `SELECT c.oid::regclass::text AS tbl FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p', 'v', 'm')
         AND (has_table_privilege('cobil_operator', c.oid, 'SELECT') OR has_table_privilege('cobil_operator', c.oid, 'INSERT')
           OR has_table_privilege('cobil_operator', c.oid, 'UPDATE') OR has_table_privilege('cobil_operator', c.oid, 'DELETE'))
       ORDER BY 1`,
    );
    expect(res.rows).toEqual([]);
  });

  it('(h) cobil_backup 은 모든 app 표를 읽을 수 있고 어떤 표에도 쓸 수 없다', async () => {
    const unreadable = await admin.query(
      `SELECT c.oid::regclass::text AS tbl FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p') AND NOT has_table_privilege('cobil_backup', c.oid, 'SELECT') ORDER BY 1`,
    );
    expect(unreadable.rows).toEqual([]);
    const writable = await admin.query(
      `SELECT c.oid::regclass::text AS tbl FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p')
         AND (has_table_privilege('cobil_backup', c.oid, 'INSERT') OR has_table_privilege('cobil_backup', c.oid, 'UPDATE')
           OR has_table_privilege('cobil_backup', c.oid, 'DELETE') OR has_table_privilege('cobil_backup', c.oid, 'TRUNCATE'))
       ORDER BY 1`,
    );
    expect(writable.rows).toEqual([]);
    const total = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'app' AND c.relkind IN ('r', 'p')`,
    );
    expect(total.rows[0].n).toBeGreaterThan(100);
  });

  it('(i) SET ROLE cobil_operator: 운영자 함수는 실행되고 표 직접 읽기는 42501 로 거부된다', async () => {
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_operator');
      const res = await admin.query<{ company: { id: string; name: string } }>(
        'SELECT app.operator_company_context($1, $2) AS company',
        [operators.operatorActiveAuthUserId, seed.companyAId],
      );
      expect(res.rows[0].company).toMatchObject({ id: seed.companyAId, name: '테스트회사A' });
    } finally {
      await admin.query('ROLLBACK');
    }

    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_operator');
      let code = '';
      try {
        await admin.query('SELECT 1 FROM app.company LIMIT 1');
      } catch (err: any) {
        code = err.code;
      }
      expect(code).toBe('42501');
    } finally {
      await admin.query('ROLLBACK');
    }
  });

  it('(j) SET ROLE cobil_backup: RLS 를 넘어 모든 회사 행을 읽고 쓰기는 42501 로 거부된다', async () => {
    const all = await admin.query<{ n: number }>('SELECT count(*)::int AS n FROM app.company');
    expect(all.rows[0].n).toBeGreaterThanOrEqual(2);

    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_backup');
      const seen = await admin.query<{ n: number }>('SELECT count(*)::int AS n FROM app.company');
      expect(seen.rows[0].n).toBe(all.rows[0].n);
    } finally {
      await admin.query('ROLLBACK');
    }

    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE cobil_backup');
      let code = '';
      try {
        await admin.query('UPDATE app.company SET id = id WHERE id = $1', [seed.companyAId]);
      } catch (err: any) {
        code = err.code;
      }
      expect(code).toBe('42501');
    } finally {
      await admin.query('ROLLBACK');
    }
  });

  it('(k) 0077 을 다시 실행해도 오류가 없고 소속은 그대로다', async () => {
    const migPath = path.resolve(process.cwd(), 'db/migrations/0077_operator_backup_roles.sql');
    const sql = fs.readFileSync(migPath, 'utf8');
    await expect(admin.query(sql)).resolves.toBeDefined();
    const res = await admin.query(MEMBERSHIP_SQL);
    expect(res.rows).toEqual(EXPECTED_MEMBERSHIP);
  });
});
```

### §3 src/server/db/adminPool.test.ts 바꾸기
1. (h) it(:47-57)에서 주소 문자열 두 곳(:49 의 PG_OPERATOR_URL 값, :54 의 connectionString 값)을 둘 다 아래 한 값으로 바꾼다. it 이름·나머지 단언은 그대로 둔다.
   `'postgres://cobil_operator@pg.corp:5432/cobil_prod'`
2. (j) it 끝(:83 `  });`) 바로 뒤, describe 닫는 줄(:84 `});`) 앞에 아래 it 6개를 원문 그대로 넣는다.

```ts
  it('(k) production + cobil_app 계정 주소 -> 관리자 전용 계정이 아니라서 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://cobil_app@pg.corp:5432/cobil_prod';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(l) production + Supabase 풀러의 postgres 계정 주소 -> 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://postgres.abcdefghijklmnop@aws-1.pooler.example.com:5432/postgres';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(m) production + Supabase 풀러의 cobil_operator 계정 주소 -> 그 문자열로 Pool 생성', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://cobil_operator.abcdefghijklmnop@aws-1.pooler.example.com:5432/postgres';

    const pool = getAdminPool();
    expect(pool).toBeDefined();
    expect(mockPoolConstructor).toHaveBeenCalledWith({
      connectionString: 'postgres://cobil_operator.abcdefghijklmnop@aws-1.pooler.example.com:5432/postgres',
      max: 10,
    });
  });

  it('(n) production + 주소 형식이 아닌 값 -> 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'cobil_operator';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(o) production + cobil_admin 계정 주소 -> 로그인할 수 없는 권한 묶음 역할이라 시작하지 않는다', () => {
    (process.env as any).NODE_ENV = 'production';
    process.env.PG_OPERATOR_URL = 'postgres://cobil_admin@pg.corp:5432/cobil_prod';

    expect(() => getAdminPool()).toThrow('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
    expect(mockPoolConstructor).not.toHaveBeenCalled();
  });

  it('(p) development 에서는 계정 이름을 검사하지 않고 PG_OPERATOR_URL 로 Pool 생성', () => {
    (process.env as any).NODE_ENV = 'development';
    process.env.PG_OPERATOR_URL = 'postgres://postgres@localhost:5432/cobil_dev';

    const pool = getAdminPool();
    expect(pool).toBeDefined();
    expect(mockPoolConstructor).toHaveBeenCalledWith({
      connectionString: 'postgres://postgres@localhost:5432/cobil_dev',
      max: 10,
    });
  });
```

### §4 src/server/db/adminPool.ts 바꾸기
1. `DEFAULT_ADMIN_CONFIG` 블록이 끝나는 줄(:12 `};`) 바로 뒤에 빈 줄 하나와 아래 선언 두 개를 넣는다.

```ts
// 운영 관리자 앱은 cobil_operator 로만 접속한다. Supabase 풀러는 계정 뒤에 '.<프로젝트 ref>' 를 붙인다.
const OPERATOR_DB_USER = /^cobil_operator(\.[a-z0-9]+)?$/;

function operatorDbUser(url: string): string {
  try {
    return decodeURIComponent(new URL(url).username);
  } catch {
    return '';
  }
}
```

2. getAdminPool 의 production 분기에서 빈 값 검사 블록(:17-19, `if (!process.env.PG_OPERATOR_URL?.trim()) { throw ... }`) 바로 뒤, `globalAdminPool = new Pool({`(:20) 앞에 아래 블록을 넣는다.

```ts
      if (!OPERATOR_DB_USER.test(operatorDbUser(process.env.PG_OPERATOR_URL.trim()))) {
        throw new Error('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
      }
```

3. 그 밖의 줄(빈 값 검사 문구, development 분기, setAdminPool, closeAdminPool, DEFAULT_ADMIN_CONFIG 값)은 바꾸지 않는다.

### §5 REPORT_PGR170-CADM1.md
레인 루트에 만든다. 담을 것: §0 의 실패 it 이름, verify 의 각 명령 결과(통과 시험 수), 바꾼 파일과 줄 수, 아래 커밋 해시.

### §6 커밋
verify 가 exit 0 일 때만 아래 한 줄로 커밋한다. PLAN.md 는 커밋에 넣지 않는다.
git commit -m "feat(db): PGR170-CADM1 관리자 앱 로그인 역할 cobil_operator·백업 읽기 역할 cobil_backup(0077)과 운영 관리자 풀 계정 검사"

## 금지
- db/migrations/0042_operator_role_split.sql·0035_operator_audit.sql·0040_operator_audit_read.sql 등 기존 마이그레이션 파일을 고치지 않는다(이미 운영에 적용됨, 체크섬 검사 scripts/db/migrate.mjs:93). 새 마이그레이션은 0077 하나만 만든다. 0075·0076 번호는 다른 세션 몫이라 쓰지 않는다.
- 0077 에 비밀번호(PASSWORD 낱말)를 넣지 않는다. ALTER ROLE 에 SUPERUSER·NOSUPERUSER·REPLICATION·NOREPLICATION 낱말을 넣지 않는다(운영 postgres 는 슈퍼유저가 아니어서 적용이 실패한다).
- cobil_backup 에 INSERT·UPDATE·DELETE·TRUNCATE 권한이나 cobil_owner·cobil_admin·cobil_app 소속을 주지 않는다. cobil_operator 에 BYPASSRLS·표 권한을 주지 않는다.
- tests/pg/w4_cadm_role_split.test.ts 를 고치지 않는다. adminPool.test.ts 의 (g)(:40-45)·(i)(:59-68)·(j)(:70-83) 단언을 지우거나 바꾸지 않는다. 시험이 실패하면 단언을 바꾸지 말고 실패 줄을 REPORT 에 적고 멈춘다.
- 오류 문구에 PG_OPERATOR_URL 값(주소·계정·비밀번호)을 넣지 않는다(src/server/db/adminPool.ts:18 의 기존 문구처럼 고정 문자열만).
- apps/admin 아래 파일(호출부 apps/admin/src/server/operatorAuth.ts:98 등)과 src/server/backup/ 아래 파일을 고치지 않는다.
- 운영 DB·.env·A:/lanes/_secrets 에 접속하거나 읽지 않는다. --no-verify·--force 를 쓰지 않는다.
