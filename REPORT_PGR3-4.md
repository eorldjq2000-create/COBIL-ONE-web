# REPORT PGR3-4 — 생산·수요예측/MRP·설비 자원 등록

## 결과
- 등록 자원 **25개 / 도메인 지도 테이블 25개** (9절 11개, 11절 8개, 13절 6개). 빠뜨린 테이블 **없음**(시험의 제외 목록 상수 `EXCLUDED_TABLES` 도 빈 배열).
- 등록 파일: `production_planning.ts`(합침, `productionplanningResources`) + `_prod`(BOM·라우팅 4) + `_order`(생산오더·실적·원가 7) + `_mrp`(11절 8) + `_equip`(13절 6) + `_zod`(열 타입 검증 조각). 200줄 이하.
- 이름: 테이블 복수형 kebab-case. 예외 `equipment` → `equipment`(불가산명사라 복수형 없음).
- 커밋 1개로 묶음(절마다 나누지 않음): `58dca33b`.

## readOnly 로 둔 테이블 (3)
| 테이블 | 근거 |
|---|---|
| `bom_component` | 규칙 ②: 상위 `bom` 에 확정 상태 APPROVED 가 있는 하위 행 |
| `cost_component` | 규칙 ②: 상위 `cost_run` 에 POSTED 가 있는 하위 행 |
| `wip_event` | 규칙 ③ 해석: 실제원가의 원천인 추가 전용 이벤트(금액 `amount_krw`). 이름 패턴에는 안 걸리지만 원장·이력 성격이라 판단 → **사람 확인 필요** |

`tax_unit_id` NOT NULL 인 테이블은 이 레인에 없다(규칙 ① 해당 0).

## 도메인 지도 ↔ 스키마 어긋난 곳 / 판단한 곳
- `mrp_run`·`crp_run`: 테이블 기본 상태는 `RUNNING`, 지도의 첫 상태는 `DRAFT`. 기본값을 따라 `initialStatus='RUNNING'`. 지도의 `DRAFT→RUNNING` 간선은 그대로 둠(DRAFT 로는 생성 불가).
- 11절 "실패 시 `FAILED` 후 재실행": 화살표 표기가 아니라서 `RUNNING→FAILED`, `FAILED→RUNNING` 으로 해석해 추가. 시험의 `EXTRA_EDGES[11]` 예외로 명시. 수요예측·mrp_run·crp_run 은 status check 제약이 없어 FAILED 가 자유 값이고, mps_plan 은 check 에 FAILED 가 있다.
- `cost_run`: check 에 `FAILED` 가 있으나 지도 9절엔 간선이 없어 등록하지 않음.
- 지도에 상태 전이가 없는 status 열 테이블(전이 미등록, 목록·필터에서 상태만 노출): `routing`(기본 DRAFT, check 없음 — 지도 문장은 "승인 라우팅"을 말하지만 전이 간선은 없음), `production_operation`(PENDING), `maintenance_plan`(ACTIVE). → **사람 확인 필요**
- `tooling`: check 없음. 지도 13절 "자산" 전이(ACTIVE→DOWN→RETIRED)를 equipment 와 동일하게 적용.
- 자산 전이는 지도 그대로 일방향(DOWN→ACTIVE 복구 간선 없음). 현실과 다를 수 있음 → 확인 필요.
- `production_order`·`maintenance_work_order`·`cost_run` 만 `document_no` 보유. 문서 약어 `PRD`·`MWO`·`CST`(발급 형식 `PRD-2026-00000001`). `cost_run` 은 `docDateColumn=period_end`, 나머지는 날짜 열이 없어 오늘(KST).
- `createSchema` 에서 뺀 열: `production_material.stock_movement_id`, `production_output.stock_movement_id` (수불 게시가 채우는 연결 열이라 클라이언트가 임의 수불 id 를 못 넣게 함). 목록에는 노출.
- updateSchema 생략: `production_output`(수불 원천), `mrp_run`·`crp_run`(입력 스냅숏 보존), 키·상태 외에 바꿀 열이 없는 `routing`. `maintenance_cost` 는 금액 열 수정 불가(cost_type·source_type 만).
- hiddenColumns: `cost_run.input_snapshot`, `mrp_run.input_snapshot` (jsonb, 이름에 snapshot).
- 열 타입: bytea·배열·tsvector 열 없음 → 제외한 열 없음.
- **발견했으나 고치지 않음(범위 밖)**: ① 자원 장치에 부모 상태 검사가 없어 `forecast_bucket`·`mps_item`·`mrp_requirement`·`crp_load` 등은 부모가 FROZEN/RELEASED 여도 쓸 수 있다(규칙 ② 의 확정 상태 목록에 FROZEN·RELEASED 가 없음). ② `date` 열이 서버 시간대 `Date` 로 직렬화되어 응답에서 UTC 로 하루 앞선 시각 문자열이 된다(`2026-06-30` → `2026-06-29T15:00:00.000Z`). 시험은 로컬 자정과 비교. ③ 부모 FK 가 DB 에 없어(회사 FK 뿐) 존재하지 않는 부모 id 로 생성돼도 DB 가 막지 않는다.

## 시험 (tests/pg/pgr3_4_*.test.ts, 12개 통과)
- `pgr3_4_registry`: ⓐ~ⓗ 전수 검사(지도 파싱 25개 = 등록, 간선 일치, check·기본값 일치, 모든 자원 GET 200 등).
- `pgr3_4_flow_prod`(생산오더 + cost_run 숨김), `_flow_mrp`(MPS 계획 + mrp_run 숨김), `_flow_equip`(정비오더): 생성 201·문서번호 형식 → 목록 → 단건 → 수정 → 전이 → 불허 전이 400 → 취소, 서버 열 본문 400(쓰기 0), 타사 404, read 권한 POST 403(쓰기 0), readOnly POST 405(쓰기 0).
- 첫 실행 한 번 `pgr3_4_registry` 의 `beforeAll` 이 실패(2건 skipped)했으나 같은 명령 재실행에서 통과. 원인 로그는 보존하지 못했음 — 공유 Postgres 경합으로 추정하나 미확인.

## verify
PLAN verify 중 **전체 vitest(`vitest.pg.config.mts` 전체)는 지시에 따라 돌리지 않음**. 실행한 것:
- `npx tsc --noEmit -p .` → exit 0 (출력 없음)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_4_` → exit 0, `Test Files 4 passed (4) / Tests 12 passed (12)`
- `npx eslint src/server tests/pg --max-warnings=0` → exit 0
- `node scripts/harness/line-guard.mjs` → `200줄 초과 파일 개수: 0 (기준선: 0)` PASS
- `node scripts/harness/error-leak-guard.mjs` → `매치 건수: 94 (기준선: 94)` PASS
- `git diff --name-only --diff-filter=MD 2af7b4d2 -- tests/pg` → 빈 출력
- `git diff --quiet 2af7b4d2 -- db src/server/http ... master.ts` → exit 0

## 수정 파일 (owns 대조: 전부 owns 안)
`src/server/resources/domains/production_planning{,_zod,_prod,_order,_mrp,_equip}.ts`, `tests/pg/pgr3_4_{registry,flow_prod,flow_mrp,flow_equip}.test.ts`, `tests/pg/fixtures/pgr3_4_{seed,flow}.ts`, `_prod_batches/PGR3-4/COMMIT_MSG.txt`, `REPORT_PGR3-4.md`. index.ts·registry.ts·types.ts·sql.ts·redact.ts·master.ts·db·src/app 무수정. 작업 중 PLAN.md 는 커밋하지 않음(작업 트리에 변경 상태로 남아 있음, 내가 바꾼 것 아님).

## git log --oneline -10 (코드 커밋 직후)
```
58dca33b feat(resources): PGR3-4 생산·수요예측/MRP·설비 자원 25개 등록과 시험
2af7b4d2 docs(resources): PGR3-0c 작업 완료 보고서 작성
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
fe702638 merge: PGR2G 통합
94f0010e fix(api): PGR2G 오류 원문 노출 제거·params 타입·v2 구독 게이트 등록·환율 null 처리
96b1efde docs(resources): PGR3-0b 작업 완료 보고서 작성
30f44421 feat(resources): PGR3-0b 민감 열 및 hiddenColumns 숨김(redactRow/toResponseRow) 구현
```
`git log -1 --format=%s` → `feat(resources): PGR3-4 생산·수요예측/MRP·설비 자원 25개 등록과 시험`

## 통합 시 주의
`index.ts` 는 건드리지 않았다. 통합 계약이 `productionplanningResources` 를 import 하면 이 레인 시험의 `registerResources` 가 이름 중복으로 실패한다(의도된 동작 — 통합 때 시험 도우미 `initPlanEnv` 의 등록 호출을 정리해야 함).
