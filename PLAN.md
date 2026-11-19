---
intent: "PGR124-RVSTR: 범용 목록·단건 응답의 row_version 은 문자열('1')인데 범용 PATCH(src/app/api/v2/r/[resource]/[id]/route.ts:103)는 row_version 을 숫자만 받는다. 화면 다수가 목록 행의 row_version 을 그대로 실어 보내(src/hooks/useStaffManagement.ts:93 → staffActions.ts:59·127, src/components/qms/tabs/QmsCapasTab.tsx:53, QmsSpecsTab.tsx:60, src/hooks/hr/useHrEvaluations.ts:30 등) 수정 저장이 400 으로 실패한다. 다른 도메인 스키마(src/server/production/w4/schema.ts:17, src/server/finance/w4/schema.ts:9, src/server/hr/w4/schema.ts:9)처럼 양의 정수와 양의 정수 문자열을 모두 받게 한다"
risk: medium
base: c7096abf
bundle: "서버 한 줄과 그 시험 하나 — 같은 날 화면 묶음 계약(PGR125)은 이 계약이 들어가야 범위가 정해져 따로 보낸다"
owns:
  - src/app/api/v2/r/[resource]/[id]/route.ts
  - tests/pg/pgr124_patch_row_version_string.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all c7096abf). 범용 PATCH 의 patchSchema(route.ts:101~105)는 def.updateSchema 에 row_version 을 더해 strict 로 묶는다. 뒤에서 row_version 은 Number() 로 비교하고(같은 파일 PATCH 처리부의 Number(currentRow.row_version) !== Number(ctx.input.row_version)) src/server/resources/sql.ts:109 의 WHERE row_version 매개변수로만 쓰인다 — 숫자로 바꿔 넘기면 뒤쪽은 그대로다. 문자열 row_version 의 범용 PATCH 를 400 으로 단언하는 시험은 없다(tests/pg·src grep \"row_version: '\" — pgr3_0b_redact.test.ts:71 은 가림 함수 입력, pgr65c_links·w4_l_driver 는 전용 경로). 범용 PATCH 라우트를 import 하는 단위 시험은 없다(src grep 'v2/r/[resource]/[id]/route'). 시험 틀은 tests/pg/pgr3_0_parties.test.ts:33~124(거래처 생성·PATCH·409 VERSION_CONFLICT)"
tests_checked:
  - "tests/pg/pgr3_0_parties.test.ts·pgr3_z_fixes.test.ts·pgr3_0_security.test.ts·pgr3_0c_params.test.ts·w4_departments_resource.test.ts 는 숫자 row_version 으로 PATCH 하므로 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr124_patch_row_version_string.test.ts tests/pg/pgr3_0_parties.test.ts tests/pg/pgr3_z_fixes.test.ts tests/pg/pgr3_0_security.test.ts tests/pg/pgr3_0c_params.test.ts tests/pg/w4_departments_resource.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR124-RVSTR — 범용 PATCH 가 문자열 row_version 을 받게 하기

이 계약의 커밋 명령: `git commit -m "PGR124-RVSTR: 범용 PATCH 가 목록 응답의 문자열 row_version 도 받게 함(양의 정수 문자열만, 그 밖은 400)"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `tests/pg/pgr124_patch_row_version_string.test.ts` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 만든 뒤 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr124_patch_row_version_string.test.ts` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 문자열 '1' 200·옛 문자열 409·마지막 '3' 200 이 실패한다(지금은 문자열이면 모두 400). 숫자 2 시험은 앞 시험이 실패해 버전이 1 이라 409 로 실패할 수 있다 — 그대로 적는다. 잘못된 문자열 7건은 지금도 400 이라 통과한다.

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, TestEnv } from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';

// PGR124: 범용 목록·단건 응답의 row_version 은 문자열('1')이다. 화면이 받은 값을 그대로 PATCH 에 실으면
// 숫자만 받던 스키마가 400 을 냈다. 양의 정수와 양의 정수 문자열을 모두 받고, 그 밖의 값은 400 이다.
describe('PGR124 범용 PATCH 의 row_version 문자열', () => {
  let env: TestEnv;
  let token: string;
  let partyId: string;
  const patch = (body: Record<string, unknown>) =>
    updateResource(
      makeReq({ method: 'PATCH', url: `/api/v2/r/parties/${partyId}`, token, companyId: env.seed.companyAId, body }),
      { params: Promise.resolve({ resource: 'parties', id: partyId }) }
    );

  beforeAll(async () => {
    env = await initTestDb('pgr124_rv');
    token = await createTestToken(env.seed.userAId);
    const res = await createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/parties', token, companyId: env.seed.companyAId,
        body: {
          party_code: `PT-${crypto.randomBytes(3).toString('hex')}`,
          legal_name: '(주)버전시험',
          trade_name: '버전',
          tax_number: '1234567890',
        },
      }),
      { params: Promise.resolve({ resource: 'parties' }) }
    );
    expect(res.status).toBe(201);
    partyId = (await res.json()).id;
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('목록이 준 문자열 row_version 으로 수정하면 200 이고 버전이 오른다', async () => {
    const res = await patch({ row_version: '1', trade_name: '문자열버전' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.row_version).toBe('2');
    expect(body.trade_name).toBe('문자열버전');
  });

  it('옛 문자열 row_version 은 409 VERSION_CONFLICT 다', async () => {
    const res = await patch({ row_version: '1', trade_name: '옛버전' });
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('VERSION_CONFLICT');
  });

  it('숫자 row_version 도 그대로 받는다', async () => {
    const res = await patch({ row_version: 2, trade_name: '숫자버전' });
    expect(res.status).toBe(200);
    expect((await res.json()).row_version).toBe('3');
  });

  it.each(['0', '-1', 'abc', '1.5', '', ' 3', '03'])('잘못된 문자열 row_version %j 은 400 이다', async (rv) => {
    const res = await patch({ row_version: rv, trade_name: '거부' });
    expect(res.status).toBe(400);
  });

  it('거부된 요청은 쓰지 않았다 — 버전 3 으로 다음 수정이 된다', async () => {
    const res = await patch({ row_version: '3', trade_name: '마지막' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.row_version).toBe('4');
    expect(body.trade_name).toBe('마지막');
  });
});
```

### §2 범용 PATCH 스키마 (이 한 줄만)
줄 번호는 base c7096abf 기준이다.
- src/app/api/v2/r/[resource]/[id]/route.ts:103 `      row_version: z.number().int().positive(),` → `      row_version: z.union([z.number().int().positive().max(Number.MAX_SAFE_INTEGER), z.string().regex(/^[1-9]\d{0,14}$/).transform(Number)]),`

:101 `  const patchSchema = def.updateSchema`·:102 `    .extend({`·:104 `    })`·:105 `    .strict();` 는 그대로 둔다.

### §3 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add "src/app/api/v2/r/[resource]/[id]/route.ts" tests/pg/pgr124_patch_row_version_string.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 파일의 통과 수(11/11 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 한 줄 바꿈, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 내용 바꾸기 금지 — §1 새 시험 밖에서 기대값·단언(toBe·toEqual·toContain)을 고치거나 지우거나 skip 하지 마라. 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- route.ts:105 의 .strict() 를 빼거나 완화하지 마라. row_version 을 optional·nullable 로 만들거나 z.coerce 로 받지 마라(빈 문자열·공백·소수가 숫자로 바뀌어 통과한다). 같은 파일의 409 VERSION_CONFLICT 비교와 src/server/resources/sql.ts:109 의 WHERE row_version 조건 수정 금지.
- 화면 파일(src/hooks·src/components) 수정 금지 — 화면 쪽은 다음 계약에서 고친다. src/server/production/w4/schema.ts:17 등 다른 도메인 스키마 수정 금지.
- tests/pg/pgr3_0_parties.test.ts:96 등 기존 시험 수정 금지. 마이그레이션 추가 금지. --no-verify 금지. owns 밖 파일 수정 금지.
