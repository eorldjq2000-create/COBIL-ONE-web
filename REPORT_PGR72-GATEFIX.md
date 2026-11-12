# PGR72-GATEFIX 완료 보고서

## 1. 개요
- **목적**: PGR65B 서버 모듈 판정(fail-closed) 도입 후 발생한 2건의 회귀 수정
  1. 시험에서 `registerResources`로 동적 등록한 `v2/r` 자원에 모듈 정보가 없어 403 `MODULE_UNMAPPED`로 차단되던 문제
  2. `POST /api/v2/imports` 요청 시 지원하지 않는 `target_type`에 대해 400 `INVALID_TARGET_TYPE` 대신 403 `MODULE_UNMAPPED`를 반환하던 문제
- **결과**: 기존 단언 변경 없이 회귀 시험 6건 및 신규 등록자원/가져오기 검증 시험 6건 전체 통과.

---

## 2. §0 선행 실패 증적 (TDD Red)
`src/server/modules/routeModuleMap.registered.test.ts` 선행 작성 후 실행 결과:

```
 RUN  v4.1.12 A:/lanes/pgr72-gate

 ❯ src/server/modules/routeModuleMap.registered.test.ts (6 tests | 2 failed) 27ms
     × R1: registered resource with module returns module 7ms
     × A1: assertRouteModules converts unmapped imports invalid target_type to 400 17ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/modules/routeModuleMap.registered.test.ts > routeModuleMap registered resources & imports target 400 (PGR72-GATEFIX) > R1: registered resource with module returns module
AssertionError: expected { kind: 'unmapped' } to deeply equal { kind: 'modules', ids: [ 'I' ] }

- Expected
+ Received

  {
-   "ids": [
-     "I",
-   ],
-   "kind": "modules",
+   "kind": "unmapped",
  }

 ❯ src/server/modules/routeModuleMap.registered.test.ts:20:74

 FAIL  src/server/modules/routeModuleMap.registered.test.ts > routeModuleMap registered resources & imports target 400 (PGR72-GATEFIX) > A1: assertRouteModules converts unmapped imports invalid target_type to 400
AssertionError: expected HttpError: 모듈 대응표에 없는 경로입니다 { …(2) } to match object { status: 400, …(1) }

- Expected
+ Received

- {
-   "code": "INVALID_TARGET_TYPE",
-   "status": 400,
+ HttpError {
+   "code": "MODULE_UNMAPPED",
+   "status": 403,
  }

 Test Files  1 failed (1)
      Tests  2 failed | 4 passed (6)
```

---

## 3. 수정 내역 (파일 및 라인)
1. `src/server/resources/types.ts`:
   - L2: `import type { W4ModuleId } from '@/server/modules/catalog';` 추가
   - L11: `module?: W4ModuleId; // v2 모듈 판정용. resourceModuleMap 에 없는 자원(시험 등록 자원)만 쓴다` 추가
2. `src/server/modules/routeModuleMap.ts`:
   - L4: `import { getResource } from '@/server/resources';` 추가
   - L94-98: `RESOURCE_MODULES[name] ?? getResource(name)?.module` 폴백 적용 (대응표 우선 순위 보장)
3. `src/server/modules/assertRouteModules.ts`:
   - L11: `pathname` 변수 추출
   - L20-26: `unmapped` 처리 진입 시 `pathname === '/api/v2/imports'` 및 유효하지 않은 `target_type`에 대해 400 `INVALID_TARGET_TYPE` 던짐
4. `src/server/modules/routeModuleMap.registered.test.ts`:
   - R1~R3, A1~A3 검증 테스트 신규 생성 (58줄)
5. 시험 픽스처 `module` 필드 보강:
   - `tests/pg/pgr3_0b_readonly.test.ts:40`: `module: 'I',`
   - `tests/pg/pgr3_0b_redact.test.ts:32`: `module: 'F',`
   - `tests/pg/pgr3_0c_params.test.ts:37`: `module: 'I',`
   - `tests/pg/pgr3_0c_redact.test.ts:33`: `module: 'I',`
   - `tests/pg/pgr3_0c_status.test.ts:27`: `module: 'I',`

---

## 4. 검증 (Verify) 결과
- `npx tsc --noEmit -p .`: exit 0 (통과)
- `npm run typecheck:strict`: exit 0 (통과)
- `npx vitest run src/server/modules/routeModuleMap.test.ts src/server/modules/routeModuleMap.registered.test.ts`:
  - 2 test files passed, 10 tests passed (exit 0)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_0b_readonly.test.ts tests/pg/pgr3_0b_redact.test.ts tests/pg/pgr3_0c_params.test.ts tests/pg/pgr3_0c_redact.test.ts tests/pg/pgr3_0c_status.test.ts tests/pg/pgr4_h_import_storage.test.ts tests/pg/pgr65b_module_gate.test.ts`:
  - 7 test files passed, 25 tests passed (exit 0)
- `node scripts/harness/line-guard.mjs`:
  - PASS: 200줄 초과 파일 개수: 0 (기준선: 0) (exit 0)
- `node scripts/harness/kst-guard.mjs`:
  - PASS (exit 0)
- `node scripts/harness/error-leak-guard.mjs`:
  - PASS: 에러 원문 노출 매치 건수: 94 (기준선: 94) (exit 0)
- `node scripts/harness/test-collection-guard.mjs`:
  - PASS: 미수집 4개 (기준선 4개) (exit 0)
- `npm run lint`:
  - [lint-flat] errors=0 warnings=206 max=220 (exit 0)

모든 검증 단계 0 에러 (exit 0) 달성.
