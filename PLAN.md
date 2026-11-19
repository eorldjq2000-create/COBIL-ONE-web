---
intent: "PGR108-PGFIX: main 푸시를 막은 pre-push pg 실패 2건을 원인대로 고친다 — ① 평가기간(evaluation_cycle)에 PGR99 가 상태 전이를 넣었는데 도메인 지도·DB 상태 제약에 그 상태가 없다 ② 감사 검색 시험의 검색어 '0042' 가 시드 감사 행의 무작위 시각·UUID 와 우연히 겹친다(실측 30회 중 1회). 같은 계약에 PGR99 화면 시험이 로딩 끝을 기다리게 하는 보강을 묶는다"
risk: medium
base: 5e5aea82
bundle: "푸시 차단 pg 2건 + 작업목록 13번(PGR99 약한 화면 시험)을 한 계약으로 묶음"
owns:
  - docs/design/pg-rebuild/01_domain_map.md
  - tests/pg/fixtures/pgr3_7_map.ts
  - db/migrations/0069_evaluation_cycle_status_check.sql
  - tests/pg/w4_h_recruiting.test.ts
  - tests/pg/pgr46_audit_query_filters.test.ts
  - src/components/staff/__tests__/staffManagement.ui.test.tsx
  - REPORT_PGR108-PGFIX.md
owns_source: "클로드 조사(11-19 23:4x, base 5e5aea82). 단독 재실행: pgr3_7 는 매번 실패, pgr46 은 단독 통과. 임시 시험으로 시드 DB 30개를 만들어 보니 회사당 감사 행 평균 31개, 그중 1회에서 membership 행 created_at '…46.004224+09' 가 '0042' 와 일치(app.record_audit_event 트리거, db/migrations/0033_audit_redaction_registry.sql:192-219 가 행 전체를 diff_summary 에 넣고, 0001_init.sql:3886 가 모든 회사 테이블에 트리거를 건다). evaluation_cycle 은 0001_init.sql:2053-2061 에서 status 기본값 'DRAFT' 이고 status 검사 제약이 없다(마이그레이션 전체 grep 결과 0068 까지 추가 제약 없음). 자원 정의 src/server/resources/domains/hr_approval_hr2.ts:60-71 은 initialStatus 'ACTIVE', transitions { ACTIVE: ['CLOSED'] }."
tests_checked:
  - "지도 01_domain_map.md 를 읽는 시험: tests/pg/fixtures/pgr3_7_map.ts(21·23절), pgr3_3_seed.ts(7·8·12절), pgr3_4_registry.test.ts, pgr3_5_map.ts(14·15·16절), pgr3_6_map.ts(17·18·22절), pgr3_8_map.ts(24~28절), pgr3_1_registry.test.ts(2·3·4·10·20절), pgr3_2_registry.test.ts(5·6·19절), pgr3_9_registry.test.ts(29·30·31절). 21절 상태 줄만 바꾸므로 pgr3_7 만 영향 — verify 에 pgr3_7·pgr3_4 를 넣는다"
  - "evaluation_cycle 에 status 를 직접 넣는 시험: tests/pg/w4_h_people.test.ts:24 ('ACTIVE' — 그대로 통과), tests/pg/w4_h_recruiting.test.ts:72 ('OPEN' — 새 제약에 걸리므로 'ACTIVE' 로 바꾼다), tests/pg/fixtures/pgr8_r2_fixture.ts:62 (status 생략 → 기본 'DRAFT' — 제약에 DRAFT 를 넣어 통과). tests/pg/w4_h_staff_management.test.ts:123 은 읽기만 한다"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_4_registry.test.ts tests/pg/pgr46_audit_query_filters.test.ts tests/pg/w4_h_recruiting.test.ts tests/pg/w4_h_people.test.ts tests/pg/w4_h_staff_management.test.ts tests/pg/pgr8_r2_res_hr.test.ts tests/pg/pgr8_r2_recruiting.test.ts && npx vitest run -c vitest.ui.config.mts src/components/staff/__tests__/staffManagement.ui.test.tsx && npx tsc --noEmit -p . && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR108-PGFIX — 푸시 차단 pg 시험 2건 보정 + PGR99 화면 시험 보강

## 확정 사실

- 실패 1: `tests/pg/pgr3_7_registry.test.ts:117` "ⓕ transitions 간선 = 지도 상태 줄" — 실제 간선에 `evaluation_cycle:ACTIVE>CLOSED` 가 있는데 지도(`docs/design/pg-rebuild/01_domain_map.md` 21절 `- 상태:` 줄의 "평가 `DRAFT → IN_REVIEW → FINALIZED`;")에 평가기간이 없다. 지도를 읽는 표 `STATE_LABELS` 는 `tests/pg/fixtures/pgr3_7_map.ts:5-15`.
- 같은 시험 :118-135 는 transitions 가 있는 자원마다 DB 에 status 검사 제약이 있고 모든 상태가 그 안에 있는지 본다. `app.evaluation_cycle`(db/migrations/0001_init.sql:2053-2061)은 status 기본값 'DRAFT', status 검사 제약 없음 → 지도만 고치면 `evaluation_cycle status check` 단언에서 다시 실패한다.
- 실패 2: `tests/pg/pgr46_audit_query_filters.test.ts:88-90` 는 `q: '0042'` 로 1건을 기대한다. 시드(initTestDb)가 만드는 감사 행 약 31개의 diff_summary 에 무작위 UUID·마이크로초 시각이 들어가 '0042' 가 우연히 겹칠 수 있다(실측 30회 중 1회, 예: created_at "…46.004224+09"). 검색 기능(src/server/operations/w4/audit.ts:36-40)은 맞게 동작한다 — 고칠 곳은 시험의 검색어다.
- 화면 시험(작업목록 13번): `src/components/staff/__tests__/staffManagement.ui.test.tsx:110-119` 와 `:121-135` 는 fetch 첫 호출만 기다리고 끝난다. 로딩이 끝난 뒤의 결과(목록 표시·오류 알림)를 기다리지 않아서, 옛 /api/hr/mbo 폴백이 응답 뒤에 되살아나도 통과할 수 있다. 화면은 `src/components/staff/MboPeriodManagementSection.tsx:35-58`(성공 시 목록, 실패 시 `toast.error(t("오류가 발생했습니다."))`), 이름 표시는 `src/components/staff/mbo/MboPeriodList.tsx:58` `{period.name}`. 시험의 t 는 그대로 돌려주는 함수(:36), sonner 는 모의(:11), beforeEach 에서 vi.clearAllMocks()(:60-61).

## 할 일

### §1 실패하는 시험부터 확인

1. 이 폴더에서 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_registry.test.ts` 를 돌려 ⓕ 가 `evaluation_cycle:ACTIVE>CLOSED` 차이로 실패하는 것을 보고서에 적는다.

### §2 도메인 지도에 평가기간 상태를 넣는다

- `docs/design/pg-rebuild/01_domain_map.md` 21절 `- 상태:` 줄에서 `평가 \`DRAFT → IN_REVIEW → FINALIZED\`;` 바로 뒤에 ` 평가주기 \`ACTIVE → CLOSED\`;` 를 넣는다(앞뒤 항목·구분자 `; ` 형식 그대로, 다른 줄은 건드리지 않는다).
- `tests/pg/fixtures/pgr3_7_map.ts` 의 `STATE_LABELS` 에서 `평가: 'evaluation',` 다음 줄에 `평가주기: 'evaluation_cycle',` 한 줄을 넣는다.

### §3 평가기간 status 검사 제약 마이그레이션

- 새 파일 `db/migrations/0069_evaluation_cycle_status_check.sql`, 내용은 정확히 아래 두 줄:

```
-- PGR108: 평가기간 상태 전이(PGR99, ACTIVE→CLOSED)에 맞춰 status 검사 제약을 둔다. DRAFT 는 열 기본값이라 허용한다. 운영 DB 의 기존 행은 검사하지 않는다(NOT VALID) — 새 쓰기부터 막는다.
alter table app.evaluation_cycle add constraint evaluation_cycle_status_check check (status in ('DRAFT', 'ACTIVE', 'CLOSED')) not valid;
```

- `tests/pg/w4_h_recruiting.test.ts:72` 의 평가기간 시드 status `'OPEN'` 을 `'ACTIVE'` 로 바꾼다(같은 파일 :40 의 채용공고 `'OPEN'` 은 다른 테이블이라 그대로 둔다). 이 파일의 단언은 하나도 바꾸지 않는다.

### §4 감사 검색 시험의 검색어를 겹칠 수 없는 글자로

- `tests/pg/pgr46_audit_query_filters.test.ts:78` 의 `'{"doc_no":"JE-2026-0042"}'` 를 `'{"doc_no":"JE-2026-QX0042"}'` 로, `:88` 의 `{ q: '0042' }` 를 `{ q: 'QX0042' }` 로 바꾼다. Q·X 는 16진수(UUID)·시각 문자열에 나올 수 없는 글자다.
- `:89` `toHaveLength(1)`, `:90` `toBe(id1)` 등 단언은 그대로 둔다.

### §5 PGR99 화면 시험이 로딩 끝을 기다리게 (작업목록 13번)

- `staffManagement.ui.test.tsx:110-119` 시험: 지금의 waitFor(fetch 호출) 다음에 `await waitFor(() => expect(screen.getByText('2026 H1')).toBeDefined());` 를 넣는다(모의 응답 :67 의 이름). 기존 `expect(firebaseOnSnapshotCalls).toBe(0);` 는 그 뒤에 그대로 둔다.
- `:121-135` 시험: 지금의 waitFor(fetch 호출) 다음, `/api/hr/mbo` 단언 앞에 `await waitFor(() => expect(toast.error).toHaveBeenCalledWith('오류가 발생했습니다.'));` 를 넣는다. 기존 `/api/hr/mbo` 단언(:134)은 그대로 둔다.

### §6 확인·보고·커밋

- frontmatter 의 verify 를 이 폴더에서 포그라운드로 돌려 종료 코드를 적는다.
- `REPORT_PGR108-PGFIX.md`: §1 실패 출력 요약, 바꾼 파일과 줄, verify 결과(통과·실패 시험 수).
- 커밋: `git add docs/design/pg-rebuild/01_domain_map.md tests/pg/fixtures/pgr3_7_map.ts db/migrations/0069_evaluation_cycle_status_check.sql tests/pg/w4_h_recruiting.test.ts tests/pg/pgr46_audit_query_filters.test.ts src/components/staff/__tests__/staffManagement.ui.test.tsx REPORT_PGR108-PGFIX.md` 후 아래 커밋 한 번.

git commit -m "PGR108-PGFIX: 평가기간 상태 지도·검사 제약(0069), 감사 검색 시험 검색어 겹침 제거, PGR99 화면 시험 로딩 끝 대기"

## 허용

- owns 의 7개 파일만 위 §2~§6 대로 고친다. 새 파일은 0069 마이그레이션과 REPORT 두 개뿐이다.
- 위 커밋 한 번.

## 금지

- 시험 단언 삭제·완화 금지(toBe→toBeDefined, 기대 개수 변경, skip, 시험 이름 변경). 특히 tests/pg/pgr3_7_registry.test.ts:117 의 toEqual 과 :130-134 의 제약 단언은 파일째 건드리지 않는다(owns 밖).
- src/server/resources/domains/hr_approval_hr2.ts:68-69 의 transitions·initialStatus 삭제·변경 금지(PGR99 기능이다).
- src/server/operations/w4/audit.ts:36-40 수정 금지(검색 기능은 정상).
- db/migrations/0001_init.sql:2053 등 0001~0068 마이그레이션 파일 수정 금지. 운영 DB 에 마이그레이션을 적용하는 명령(supabase db push, 원격 psql 접속) 금지.
- push·병합·리베이스 금지. owns 밖 파일 수정 금지(src/data/landing/slotManifest.generated.ts:1 포함).
