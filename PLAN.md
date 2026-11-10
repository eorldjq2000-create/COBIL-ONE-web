---
intent: "PGR46-AWFX — 감사로그·WORM 화면 보정. 감사로그 화면의 지점 필터는 요청에 실리지 않아 무효이고, 통합 검색은 actor_id(uuid) 정확일치로만 보내 이름·전표번호를 치면 서버 스키마 검증이 실패해 모든 필터가 조용히 사라진다. WORM 화면은 해시가 아닌 diff_summary·id 를 SHA-256 체크섬으로 보여주고 내보내며, 조회 실패를 사용자에게 알리지 않는다."
risk: medium
owns:
  - "src/server/operations/w4/audit.ts"
  - "src/server/operations/w4/schemas.ts"
  - "src/server/operations/w4/types.ts"
  - "src/app/api/v2/operations/audit/route.ts"
  - "src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx"
  - "src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx"
  - "src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx"
  - "tests/pg/pgr46_audit_query_filters.test.ts"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "REPORT_PGR46-AWFX.md"
owns_source: "클로드 확인(11-11 03:00, 합류 레인 기준). 감사 조회 서버 src/server/operations/w4/audit.ts queryAuditEvents 는 actorId, resourceType, action, from, to 만 걸고 SELECT 에 branch_id 와 해시 열이 없다. app.audit_event 는 db/migrations/0001_init.sql:3263 정의이고 _record_template(0001_init.sql:124) 상속으로 branch_id uuid 를 가지며 before_hash, after_hash bytea 가 있다. 해시 열은 0031_branch_scope.sql:68 의 기록 트리거가 채우지 않아 대부분 null 이다. audit_event 는 0001_init.sql:4273 append_only_audit 트리거로 수정·삭제가 막혀 있다(WORM 표시 근거). 스키마 AuditQuerySchema 는 src/server/operations/w4/schemas.ts:27, 옵션 타입 AuditQueryOptions 는 types.ts:21. 경로 src/app/api/v2/operations/audit/route.ts:13-23 은 safeParse 실패 시 limit 50 만 남기고 모든 필터를 버린다. queryAuditEvents 와 AuditQuerySchema 의 호출부는 이 경로 하나뿐이다(grep). 이 경로를 부르는 시험은 tests/pg/w4_z_http.test.ts:12,95,105 이다. 화면 AuditLogsContent.tsx:33 branchFilter 는 :79 의존 배열에만 있고 :50-56 요청 파라미터에 없다. :103-107 지점 select 의 선택지는 HQ, A지점 하드코딩이다. :56 은 검색어를 actor_id 로 보낸다. 지점 목록은 src/components/dashboard/AiSearchTab.tsx:47 처럼 /api/v2/r/branches 로 가져온다. WormComplianceContent.tsx:31 이 /api/v2/operations/audit?limit=50 을 부르고, :35-36 은 실패를 console.error 만 한다. :62 과 :130 은 체크섬 자리에 diff_summary 나 id 를 넣는다. :17 과 :31 은 any 타입이다."
verify: "npm run check-i18n && npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx src/app/[lang]/settings/__tests__/audit_access_logs.ui.test.tsx && npx vitest run -c vitest.pg.config.mts tests/pg/pgr46_audit_query_filters.test.ts tests/pg/w4_z_http.test.ts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
tests_checked: "queryAuditEvents·감사 경로를 부르는 PG 시험은 w4_z_http.test.ts 하나, 두 화면 UI 시험은 audit_access_logs.ui.test.tsx 하나다. 둘 다 verify 에 넣고 수정하지 않는다. 새 단언은 새 파일 2개에 쓴다."
open:
  - none
---

# PGR46-AWFX — 감사로그·WORM 화면 보정

## 할 일 1 — 실패하는 시험 먼저
새 파일 2개를 먼저 쓰고 실행해 실패 줄을 REPORT 에 붙인다.

`tests/pg/pgr46_audit_query_filters.test.ts` (기존 PG 시험 tests/pg/w4_z_http.test.ts 의 준비 방식을 그대로 따른다)
- it "branch_id 로 거른다": 같은 회사에 branch_id 가 다른 audit_event 2행을 넣고 queryAuditEvents(..., { branchId: A }) 가 A 행 1개만 돌려준다.
- it "q 로 action·resource_type·diff_summary 를 부분 검색한다": diff_summary 에 {"doc_no":"JE-2026-0042"} 인 행과 아닌 행을 넣고 { q: '0042' } 가 1행만, { q: 'journal' } 이 resource_type 'journal_entries' 행만 돌려준다(대소문자 무시).
- it "해시는 hex 로 돌려준다": after_hash 를 decode('abcd','hex') 로 넣은 행은 after_hash_hex 가 'abcd', 해시가 없는 행은 null 이다. 결과 행에 ip_hash, before_hash, after_hash 키가 없다.
- it "경로는 uuid 가 아닌 actor_id 를 400 으로 거절한다": route GET 에 actor_id=홍길동 을 보내면 상태 400 이고, 이때 쿼리가 실행되지 않는다(조회 결과가 아닌 오류 본문).

`src/app/[lang]/settings/__tests__/audit_worm_filters.ui.test.tsx` (목 구성은 audit_access_logs.ui.test.tsx 와 같게)
- it "지점을 고르면 branch_id 가 요청에 실린다": /api/v2/r/branches 목이 [{id:'b-1', name:'본사'}] 를 주고, 지점 select 에서 '본사' 를 고르면 마지막 감사 요청 URL 에 branch_id=b-1 이 있다.
- it "검색어는 q 로 보낸다": 검색창에 'JE-0042' 를 입력하면 마지막 요청 URL 에 q=JE-0042 가 있고 actor_id 는 없다.
- it "WORM 체크섬은 after_hash_hex 만 보여준다": 목 이벤트 2개(after_hash_hex 'abcd', null, 둘 다 diff_summary 있음) → 화면에 'abcd' 가 있고 diff_summary 문자열은 체크섬 칸에 없으며 두 번째 행 체크섬 칸은 '-'.
- it "WORM 조회 실패 시 toast.error": 감사 요청이 500 이면 toast.error 가 '감사 로그를 불러오지 못했습니다.' 로 1번 불린다.

## 할 일 2 — 서버
- types.ts:21 AuditQueryOptions 에 `branchId?: string; q?: string;` 추가.
- schemas.ts:27 AuditQuerySchema 에 `branch_id: z.string().uuid().optional()`, `q: z.string().trim().min(1).max(100).optional()` 추가.
- audit.ts queryAuditEvents: branchId 가 있으면 `AND branch_id = $n`. q 가 있으면 `AND (action ILIKE $n OR resource_type ILIKE $n OR diff_summary::text ILIKE $n)` 이고 값은 `'%' + q의 %·_·\ 를 \ 로 이스케이프한 값 + '%'` 하나를 params 에 넣어 같은 $n 을 세 번 쓴다. SELECT 에 `branch_id, encode(after_hash, 'hex') AS after_hash_hex` 를 추가한다. ip_hash·before_hash·after_hash 원본은 계속 SELECT 하지 않는다.
- route.ts:13-23: branch_id, q 를 safeParse 입력에 추가하고 queryAuditEvents 옵션에 branchId, q 로 넘긴다. safeParse 가 실패하면 기본값으로 대체하지 말고 400 을 낸다. 400 은 `throw new HttpError(400, 'VALIDATION_ERROR', '조회 조건이 올바르지 않습니다')` 로 낸다(HttpError 의 import 경로는 src/app/api/v2/operations/destruction-jobs/[id]/status/route.ts:22 가 쓰는 것과 같게). 새 오류 헬퍼를 만들지 않는다.

## 할 일 3 — 감사로그 화면 AuditLogsContent.tsx
- :103-107 하드코딩 선택지(HQ, A지점)를 지우고, 마운트 시 v2Fetch 로 `/api/v2/r/branches` 를 불러 `{id, name}` 목록으로 option 을 만든다(value=id, 표시=name, 첫 option 은 ALL/'전체 지점' 유지). 목록 조회 실패 시 toast.error('지점 목록을 불러오지 못했습니다.') 후 '전체 지점' 만 둔다.
- :50-56 에 `if (branchFilter !== 'ALL') params.set('branch_id', branchFilter);` 를 추가하고, :56 의 actor_id 를 `q` 로 바꾼다.
- placeholder 를 t('작업 유형·모듈·내용 검색') 으로 바꾼다(실제 검색 범위와 맞춤).
- 표의 지점 칸(:147)은 log.branch_id 로 지점 목록에서 이름을 찾아 보여주고, 없으면 '-'.

## 할 일 4 — WORM 화면 WormComplianceContent.tsx
- 이벤트 타입을 any 대신 `{ id: string; action: string; resource_type: string; resource_id: string | null; actor_id: string | null; occurred_at: string; after_hash_hex: string | null }` 로 선언하고 :17, :31 에 쓴다.
- v2 에 없는 옛 필드 대체(actionType, targetModule, targetId, operator_uid, timestamp, worm_hash)를 :56-62 와 :126-131 에서 지운다.
- 체크섬은 `l.after_hash_hex || '-'`(표), CSV 는 `l.after_hash_hex || ''`. 헤더 'SHA256_체크섬' 은 그대로.
- :35-36 catch 에 `toast.error(t('감사 로그를 불러오지 못했습니다.'))` 추가(console.error 는 남겨도 됨).

## 할 일 5 — 사전
새 문구 4개('지점 목록을 불러오지 못했습니다.', '작업 유형·모듈·내용 검색', '감사 로그를 불러오지 못했습니다.' 와 할 일 3 에서 새로 생긴 키)를 ko 는 키=값, en·ja·zh 는 번역으로 파일 끝에 덧붙인다. node fs 로 쓰고 BOM 없음. 기존 키·값 변경 금지.

## 보고
REPORT_PGR46-AWFX.md 에 할 일 1 실패 줄, 수정 후 새 시험 2개 통과 줄, verify 각 명령 exit code.

## 금지
- 지점 필터·검색창을 지우거나 숨겨서 해결 금지(AuditLogsContent.tsx:103 의 select, :120 의 input 은 남는다).
- 체크섬 칸을 지우거나 diff_summary·id 를 체크섬 자리에 남기는 것 금지(WormComplianceContent.tsx:130).
- route.ts:23 처럼 검증 실패 시 기본값으로 대체해 필터를 버리는 동작을 남기는 것 금지.
- audit_access_logs.ui.test.tsx, w4_z_http.test.ts 수정 금지. 단언 삭제·완화·skip 금지.
- 마이그레이션 추가 금지(열은 이미 있다). ip_hash 를 SELECT 에 넣는 것 금지.
- owns 밖 수정 금지. 커밋하지 않는다.
