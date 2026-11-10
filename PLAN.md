---
intent: "PGR32-MIXFIX — 합친 레인(검수 대기 6개)의 PG 전체 실패 5건을 고친다. 결재 시험 3건은 반려 사유 필수 규칙(AS2) 뒤 시험 도우미가 사유 없이 반려해서, 기능 설정 시험 2건은 모듈 켜기·끄기(WL4)가 응답에 modules 를 더해서 깨졌다."
risk: medium
bundle: "통합 병합 전 PG 전체 녹색을 만드는 시험 보정 2건 묶음 — 두 원인 모두 클로드가 확정."
owns:
  - "tests/pg/fixtures/w4_a_api.ts"
  - "tests/pg/w4_c_integration.test.ts"
  - "tests/pg/w4_a_scope.test.ts"
  - "REPORT_PGR32-MIXFIX.md"
owns_source: "클로드 확인(11-10 14:25) — 합친 레인 PG 전체: 297 파일 중 3 실패·5건. 통합 브랜치에서 재현: w4_a_atomicity·w4_a_scope 3건 실패(expected 400 to be 200, [200,400] vs [200,409]), w4_c_integration 은 통과 → 합친 레인 쪽 원인. 원인 줄: src/server/engines/approval/act.ts:14(REJECT 사유 없으면 400 COMMENT_REQUIRED), tests/pg/fixtures/w4_a_api.ts:38-40(decision 이 사유 없음), src/server/auth/readFeatureFlags.ts(WL4 가 modules 필드 추가), tests/pg/w4_c_integration.test.ts:28,34(toEqual 정확 비교)."
verify: "npx tsc --noEmit && npx vitest run -c vitest.pg.config.mts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 원인 (클로드가 확정했다 — 서버 코드는 옳다, 고치지 마라)
1. src/server/engines/approval/act.ts:14 는 REJECT 에 사유가 없으면 400 COMMENT_REQUIRED(사장님 정책: 반려 사유 필수). 시험 도우미 tests/pg/fixtures/w4_a_api.ts:38-40 `decision()` 은 사유를 넣지 않는다 → w4_a_atomicity.test.ts:39·:82, w4_a_scope.test.ts:90 의 반려가 400.
2. src/server/auth/readFeatureFlags.ts 가 WL4 로 응답에 `modules` 를 더했다. tests/pg/w4_c_integration.test.ts:28,34 는 `toEqual({flags, status})` 로 정확히 비교해 깨진다.

## 할 일
1. tests/pg/fixtures/w4_a_api.ts:38-40 의 decision 을 `action === 'REJECT'` 일 때 `comment: '시험 반려 사유'` 를 넣도록 바꾼다(다른 action 은 그대로). 이 함수를 쓰는 시험 6개 파일(git grep -l "decision(" tests/pg)이 모두 영향을 받으니 전부 돌린다.
2. tests/pg/w4_a_scope.test.ts 에 시험 1개 추가: 사유 없는 REJECT(`{...decision(id,1,'REJECT'), comment: undefined}` 대신 decision 을 쓰지 않고 객체를 직접 만들어) → 400, body.code === 'COMMENT_REQUIRED', 결재 상태와 행 수 불변.
3. tests/pg/w4_c_integration.test.ts:28 과 :34 의 기대값에 `modules: expect.any(Object)` 를 더한다. flags·status 는 지금처럼 정확히 비교한다. modules 내용은 tests/pg/wl4_modules.test.ts·wl4_modules_routes.test.ts 가 검사한다는 주석 한 줄.
4. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, `npx vitest run -c vitest.pg.config.mts` 전체. 요약 줄 원문을 REPORT 에. 실패가 남으면 그 시험 파일:줄과 원문을 REPORT 에 적고 멈춘다.

## 금지
- src/server/engines/approval/act.ts:14, src/server/auth/readFeatureFlags.ts 등 서버 코드 수정.
- w4_a 시험의 기대값(200·409·REJECTED)을 400 으로 바꾸는 것, 시험 삭제·skip.
- w4_c_integration.test.ts:28,34 에서 flags·status 비교를 느슨하게 하는 것.
