---
intent: "PGR72-GATEFIX: PGR65B 서버 모듈 판정(fail-closed)이 ① 시험에서 registerResources 로 등록한 v2/r 자원을 대응표에 없다며 403 MODULE_UNMAPPED 로 막고 ② POST /api/v2/imports 의 지원하지 않는 target_type 을 400 이 아니라 403 으로 돌려준다. 회귀 시험 6건(pgr3_0b/0c 5건, pgr4_h 1건)을 단언 변경 없이 다시 통과시킨다"
risk: medium
base: "a009f9a4"
owns:
  - src/server/resources/types.ts
  - src/server/modules/routeModuleMap.ts
  - src/server/modules/assertRouteModules.ts
  - src/server/modules/routeModuleMap.registered.test.ts
  - tests/pg/pgr3_0b_readonly.test.ts
  - tests/pg/pgr3_0b_redact.test.ts
  - tests/pg/pgr3_0c_params.test.ts
  - tests/pg/pgr3_0c_redact.test.ts
  - tests/pg/pgr3_0c_status.test.ts
  - REPORT_PGR72-GATEFIX.md
owns_source: "클로드 조사(레인 rebuild/pgr35-all HEAD edb9559c, 메인 PC PG 재현 11-12 19:55). resolveRouteModules 호출부는 src/server/modules/assertRouteModules.ts:11 하나(시험 제외, grep -rn resolveRouteModules src). assertRouteModules 호출부는 src/server/http/defineRoute.ts:70, :92 두 곳이며 시그니처를 바꾸지 않으므로 수정하지 않는다. ResourceDef 에 선택 필드 module 을 더하는 것이라 기존 registerResources 호출부는 수정 불필요. 수정 파일 8개 + 새 파일 2개."
tests_checked: "실패 6건: tests/pg/pgr3_0b_readonly.test.ts(readOnly 목록·단건 200), tests/pg/pgr3_0b_redact.test.ts(생성·목록 201/200), tests/pg/pgr3_0c_params.test.ts, tests/pg/pgr3_0c_redact.test.ts, tests/pg/pgr3_0c_status.test.ts, tests/pg/pgr4_h_import_storage.test.ts:83(bad-target 400). 지켜야 할 기존 단언: src/server/modules/routeModuleMap.test.ts:68-86(no-such-resource·imports zzz·exports zzz 는 resolveRouteModules 가 unmapped), tests/pg/pgr65b_module_gate.test.ts 전체. vitest.pg.config.mts:18 COBIL_TEST_GRANT_ALL_MODULES='1' 이라 모듈 활성 검사는 시험에서 통과한다(막히는 것은 MODULE_UNMAPPED 뿐)."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/modules/routeModuleMap.test.ts src/server/modules/routeModuleMap.registered.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_0b_readonly.test.ts tests/pg/pgr3_0b_redact.test.ts tests/pg/pgr3_0c_params.test.ts tests/pg/pgr3_0c_redact.test.ts tests/pg/pgr3_0c_status.test.ts tests/pg/pgr4_h_import_storage.test.ts tests/pg/pgr65b_module_gate.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/test-collection-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR72-GATEFIX 모듈 판정 회귀 2건 수정

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 재현: `npx vitest run -c vitest.pg.config.mts <위 6개 파일>` → 5건 `expected 403 to be 200/201`, pgr4_h 1건 `expected 403 to be 400`. 노트북 7a1f1900 하네스에서도 같은 6건이 실패했다.
- 원인 ①: `src/server/modules/routeModuleMap.ts:93-96` 은 v2/r 경로를 `RESOURCE_MODULES[segs[1]]` 로만 찾는다. 시험은 `registerResources` 로 'test-parties-ro', 'test-redact-cards', 'test-params-party', 'test-bank-accounts-pgr3-0c', 'test-uom-pgr3-0c' 를 등록하는데 이 이름은 `src/server/modules/resourceModuleMap.ts` 에 없으므로 unmapped → `src/server/modules/assertRouteModules.ts:17-19` 403 MODULE_UNMAPPED.
- 원인 ②: `src/server/modules/routeModuleMap.ts:104-111` 은 imports POST 의 target_type 이 `IMPORT_TARGET_MODULES` 에 없으면 unmapped → 403. 원래는 `src/server/import/storeOriginal.ts:35-37` 이 400 INVALID_TARGET_TYPE 을 냈다. 스키마 검사(`src/server/http/defineRoute.ts:58-64`)가 assertRouteModules(`defineRoute.ts:92`)보다 먼저 돌아서, 이 시점에 target_type 은 항상 길이 1 이상 문자열이다.
- `src/server/modules/routeModuleMap.test.ts:81-83` 은 resolveRouteModules 가 imports zzz 를 unmapped 로 내는 것을 단언한다. 그래서 400 변환은 resolveRouteModules 가 아니라 assertRouteModules 에서 한다(이 단언을 바꾸지 마라).

## §0 할 일 1번: 실패하는 시험부터
새 파일 `src/server/modules/routeModuleMap.registered.test.ts`(80줄 이하)를 먼저 쓰고 §1 전에 돌려 R1, A1 이 실패하는 것을 보고서에 적는다.

| 이름 | 준비·호출 | 기대 |
|---|---|---|
| R1 | `registerResources([{ name: 'pgr72-reg-mod', table: 'party', resourceType: 'party', module: 'I', createSchema: z.object({}), listColumns: [] }])` 후 `resolveRouteModules({ pathname: '/api/v2/r/pgr72-reg-mod' })` | `toEqual({ kind: 'modules', ids: ['I'] })` |
| R2 | `registerResources([{ name: 'pgr72-reg-nomod', table: 'party', resourceType: 'party', createSchema: z.object({}), listColumns: [] }])`(module 없음) 후 `resolveRouteModules({ pathname: '/api/v2/r/pgr72-reg-nomod' })` | `toEqual({ kind: 'unmapped' })` |
| R3 | `resolveRouteModules({ pathname: '/api/v2/r/journal-entries' })`(대응표 우선) | `toEqual({ kind: 'modules', ids: ['F'] })` |
| A1 | `assertRouteModules({} as any, '00000000-0000-4000-8000-000000000001', { req: new Request('http://localhost/api/v2/imports', { method: 'POST' }), input: { target_type: 'unknown' } })` | rejects, `HttpError` 이고 `status === 400`, `code === 'INVALID_TARGET_TYPE'` |
| A2 | A1 과 같되 pathname `/api/v2/import-presets`, input `{ target_type: 'unknown' }` | rejects, `status === 403`, `code === 'MODULE_UNMAPPED'`(프리셋은 바꾸지 않는다) |
| A3 | A1 과 같되 pathname `/api/v2/no-such`, input `{}` | rejects, `status === 403`, `code === 'MODULE_UNMAPPED'` |

import: `registerResources` 는 `@/server/resources`, `HttpError` 는 `@/server/http/errors`, `z` 는 `zod`. A1~A3 는 unmapped 에서 DB 조회 전에 던지므로 client 는 `{} as any` 로 충분하다.

## §1 구현 (이 줄들만 바꾼다)
1. `src/server/resources/types.ts:9` 아래(hiddenColumns 다음 줄)에 선택 필드 추가:
   `module?: W4ModuleId; // v2 모듈 판정용. resourceModuleMap 에 없는 자원(시험 등록 자원)만 쓴다`
   파일 맨 위에 `import type { W4ModuleId } from '@/server/modules/catalog';`
2. `src/server/modules/routeModuleMap.ts:93-96` 을 다음 뜻으로 바꾼다: `const name = segs[1]; const mod = name ? (RESOURCE_MODULES[name] ?? getResource(name)?.module) : undefined; return mod ? { kind: 'modules', ids: [mod] } : { kind: 'unmapped' };` — `getResource` 는 `@/server/resources` 에서 import. 대응표 값이 있으면 대응표가 이긴다(R3).
3. `src/server/modules/assertRouteModules.ts:17-19` 의 unmapped 처리 앞에 다음 한 가지 경우만 400 으로 바꾼다: `pathname === '/api/v2/imports'` 이고 `typeof (input as any)?.target_type === 'string'` 이고 `!(target_type in IMPORT_TARGET_MODULES)` → `throw new HttpError(400, 'INVALID_TARGET_TYPE', '지원하지 않는 대상입니다')`. 메시지에 사용자 입력을 넣지 마라. 나머지 unmapped 는 지금처럼 403 MODULE_UNMAPPED. pathname 은 이미 `new URL(args.req.url).pathname` 으로 계산하므로 변수로 빼서 두 곳에서 쓴다.
4. 시험 고정물에 module 한 줄씩 추가(각 파일의 `resourceType: 'party',` 바로 다음 줄). 단언·다른 줄은 건드리지 마라:
   - `tests/pg/pgr3_0b_readonly.test.ts:39` 다음 → `module: 'I',`(table party)
   - `tests/pg/pgr3_0b_redact.test.ts:31` 다음 → `module: 'F',`(table corporate_card, 대응표 'corporate-cards' 가 F). `:47-49` 의 'test-unit' 은 등록하지 않는 단위 객체라 건드리지 않는다.
   - `tests/pg/pgr3_0c_params.test.ts:36` 다음 → `module: 'I',`(party)
   - `tests/pg/pgr3_0c_redact.test.ts:32` 다음 → `module: 'I',`(party_bank_account)
   - `tests/pg/pgr3_0c_status.test.ts:26` 다음 → `module: 'I',`(uom)
5. `tests/pg/pgr4_h_import_storage.test.ts` 는 수정 금지(§1-3 으로 통과해야 한다).

## 금지 (쉬운 길 이름으로)
- resolveRouteModules 나 assertRouteModules 에서 unmapped 를 통과(허용)로 바꾸기, `name.startsWith('test-')` 같은 시험 전용 분기, `VITEST`·`NODE_ENV` 검사.
- `resourceModuleMap.ts` 에 시험 자원 이름 추가.
- `routeModuleMap.test.ts`, `pgr65b_module_gate.test.ts`, `pgr4_h_import_storage.test.ts` 수정. 어떤 시험이든 단언 삭제·완화·skip.
- import-presets·exports·d 분기 동작 변경.

## 허용
- 위 5개 시험 파일에 `module:` 한 줄씩 추가하는 것(고정물 보강이지 단언 변경이 아니다).
- 새 시험 파일 작성, 보고서 작성.

## 완료 조건
- `tests/pg/pgr4_h_import_storage.test.ts:83` 이 400, `src/server/modules/routeModuleMap.test.ts:81-83` 이 그대로 통과.
- verify 전체 exit 0. 실패하면 고친 척하지 말고 실패 시험 이름과 오류를 보고서에 적고 멈춘다.
- 보고서 `REPORT_PGR72-GATEFIX.md`: §0 선행 실패 증적(R1·A1 실패 출력), 바꾼 파일:줄, verify 결과.
- 커밋: `git add` 로 owns 파일만 올리고 `fix(modules): PGR72-GATEFIX 등록 자원 모듈 판정·가져오기 대상 400` 으로 커밋한다. push 금지.
