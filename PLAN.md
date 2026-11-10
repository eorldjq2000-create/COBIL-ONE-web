---
intent: "PGR35-JEV2 — 통합 단위 시험 실패 3건(src/hooks/finance/useJournalEntries.scope.test.ts)을 지우지 않고 v2 동작 시험으로 다시 쓴다. 전표 화면이 Firestore 에서 v2 로 바뀌어 옛 시험이 존재하지 않는 Firestore 호출을 기대한다. 지점 범위 보호는 서버 RLS 가 하므로 그 보호를 PG 시험으로 새로 증명한다(옛 시험이 지키던 '지점 격리'를 잃지 않는다)."
risk: medium
bundle: "전표 지점 시험 v2 재작성 — 화면 시험 1파일과 PG 시험 1파일을 한 계약으로, 옛 시험의 보호 대상(지점 격리)을 새 층에서 되살리는 한 묶음."
owns:
  - "src/hooks/finance/useJournalEntries.scope.test.ts"
  - "src/hooks/finance/useJournalEntries.v2.test.ts"
  - "tests/pg/w4_jev2_branch_scope.test.ts"
  - "REPORT_PGR35-JEV2.md"
owns_source: "클로드 확인(11-10 18:50) — 합류 레인 pgr35-all fb755185. 현재 훅 src/hooks/finance/useJournalEntries.ts:1-101 은 v2 전표 목록(GET /api/v2/journal-entries)만 부르고 firebase 호출이 없다(:18-35, :44-70). 옛 시험 :80-159 의 3건이 firebase/firestore 목의 onSnapshot 호출 1회·branch_uid in 절·28개 초과 경고를 기대해 실패. 지점 격리는 서버가 한다: db/migrations/0001_init.sql:3892 정책 company_branch_scope 의 조건(branch_id 가 비었거나 회사 전체 권한이거나 허용 지점 목록에 있음), 허용 지점 판정 함수 :3455-3463(app.allowed_branch_ids 설정값), 설정 위치 begin_request :3475-3515. 라우트 src/app/api/v2/journal-entries/route.ts:1-24. PG 시험 환경 선례 tests/pg/fixtures/w4_f_env.ts, tests/pg/pgr2a_read_authz.test.ts:17(GET 라우트 직접 호출 방식)."
verify: "npx tsc --noEmit && npx vitest run src/hooks/finance/useJournalEntries.v2.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/w4_jev2_branch_scope.test.ts"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**옛 시험 파일을 통째로 삭제하거나 단언을 줄여 통과시키는 것 금지(사장님 규칙). 옛 시험이 지키던 대상은 아래 새 시험이 이어받는다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 원인 (클로드가 확정 — 훅 코드는 옳다, 고치지 마라)
- useJournalEntries.ts 는 v2 로 바뀌어 Firestore 를 쓰지 않는다. 옛 시험(.scope.test.ts)은 Firestore 목만 검사하므로 실패한다.
- 지점 범위는 이제 서버 RLS 가 막는다(owns_source 의 0001_init.sql:3892). 클라이언트는 지점 조건을 만들지 않는 게 맞다.

## 할 일
1. git mv src/hooks/finance/useJournalEntries.scope.test.ts src/hooks/finance/useJournalEntries.v2.test.ts 하고 내용을 아래로 다시 쓴다(첫 줄 `// @vitest-environment jsdom`, @testing-library/react 의 renderHook·waitFor 사용 — 같은 저장소 선례 src/hooks/__tests__/fu1LedgerJournal.test.ts). useAuth·useApiClient·useJournalOcr·useJournalApi 는 목, firebase/firestore 와 @/lib/firebase 는 호출되면 즉시 throw 하는 목(Firestore 를 안 쓴다는 증명). apiFetch 목은 요청 경로·메서드가 맞을 때만 `{ ok: true, json: async () => ({ items }) }`, 아니면 ok:false.
   - (T1) 전체 범위: 첫 로드에서 apiFetch 가 '/api/v2/journal-entries' 로 정확히 1회, 다른 경로 0회, entries 에 응답 항목이 들어간다, firebase 목 호출 0회.
   - (T2) 지점 범위(setClientBranchScope(['B1','공통']) 와 30개 지점 두 경우): 요청 URL 에 'branch' 가 들어간 질의가 없고(클라이언트는 지점 조건을 만들지 않는다 — 서버가 처리), 요청은 1회, 28개 초과 경고 console.warn 도 나오지 않는다.
   - (T3) loadMore: 첫 응답 items 50개(posting_date 가 있는 항목, 마지막 항목 posting_date '2026-01-31') → hasMore true → loadMore 호출 시 두 번째 요청 URL 이 '/api/v2/journal-entries?to=2026-01-31'(encodeURIComponent 적용), 이미 있는 id 는 중복 추가되지 않고 새 id 만 늘어난다, 두 번째 응답이 50개 미만이면 hasMore false.
   - (T4) hasMore 가 false 면 loadMore 는 요청을 보내지 않는다(apiFetch 호출 수 불변).
   - (T5) 첫 응답이 ok:false → entries 는 비어 있고 hook 은 예외 없이 console.error 1회.
2. tests/pg/w4_jev2_branch_scope.test.ts 신규(200줄 이하). 환경·시드는 tests/pg/fixtures/w4_f_env.ts 와 tests/pg/pgr2a_read_authz.test.ts:17 방식(GET 라우트 직접 호출)을 따른다. 허용 지점 설정 방법은 app.begin_request(db/migrations/0001_init.sql:3475-3515)와 app.current_allowed_branch_ids(:3455-3463)를 읽어 확정한다 — 확정하지 못하면 이유를 REPORT 에 적고 멈춘다(추측 금지).
   - 준비: 같은 회사에 지점 B1·B2 와 분개 3건(branch_id B1, branch_id B2, branch_id 비움)을 관리자 연결로 직접 INSERT(document_no·idempotency_key 서로 다르게, status 'DRAFT').
   - (a) 허용 지점이 [B1] 뿐인 구성원이 GET /api/v2/journal-entries → 응답 항목에 B1 분개와 지점 없는 분개만 있고 B2 분개는 없다.
   - (b) 허용 지점이 [B2] 뿐이면 B2 분개와 지점 없는 분개만.
   - (c) 회사 전체 권한 구성원은 3건 모두.
   - (d) 허용 지점이 비어 있고 회사 전체 권한도 없는 구성원은 지점 없는 분개만(B1·B2 모두 안 보임).
   - 각 경우 응답 개수와 분개 id 목록을 정확히 단언(toEqual).
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, 위 verify 두 시험. 그다음 단위 전체 `npx vitest run` — useJournalEntries 관련 실패가 0건인지(다른 기존 실패는 이름만 REPORT 에). 요약 줄 원문을 REPORT 에.

## 금지
- 옛 시험 3건을 삭제·skip·todo 로 두는 것, 단언 수를 줄이는 것(새 시험이 단언을 더 많이 갖는다).
- src/hooks/finance/useJournalEntries.ts:1-101 수정, 서버 코드·마이그레이션 수정.
- 새 PG 시험이 B1 또는 B2 분개를 응답에 허용하는 쪽으로 기대값을 느슨하게 맞추는 것(위 (a)(b)(d)는 정확히 그 목록이어야 한다).
