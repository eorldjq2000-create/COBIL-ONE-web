---
intent: "PGR44-ZU1F — PGR37-ZU1 보정. 접속기록 화면이 서버에 없는 검토 경로(access-log-reviews)를 부르고, v2 응답에 없는 days·anomalies 를 읽는 것을 서버 쪽에 실제로 만들어 연결한다(개인정보 안전성 확보조치 기준 제8조 월 1회 이상 접속기록 점검)."
risk: high
bundle: "PGR37-ZU1 불합격 보정 단독 계약 — 새 마이그레이션 1, 새 서버 경로 1, 기존 경로 확장 1, 화면 2파일이라 묶을 대상 없음."
owns:
  - "db/migrations/0047_access_log_review.sql"
  - "src/server/operations/w4/accessLogSummary.ts"
  - "src/server/operations/w4/accessLogReview.ts"
  - "src/app/api/v2/operations/access-logs/route.ts"
  - "src/app/api/v2/operations/access-log-reviews/route.ts"
  - "src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx"
  - "src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx"
  - "src/app/[lang]/settings/__tests__/audit_access_logs.ui.test.tsx"
  - "tests/pg/pgr44_access_log_review.test.ts"
  - "src/locales/ko.json"
  - "src/locales/en.json"
  - "src/locales/ja.json"
  - "src/locales/zh.json"
  - "REPORT_PGR44-ZU1F.md"
owns_source: "클로드 확인(11-11 02:10, 레인 rebuild/pgr44-zu1f = pgr35-all 8206babd + ZU1 1차 결과 239c0c34 병합 8336b6e8). 화면 결함은 AccessLogReviewPanel.tsx:31-37(POST /api/v2/operations/access-log-reviews, 본문 period·result·note·findings — 서버에 경로 없음)과 AccessLogsContent.tsx:19·34-35(access-logs?from=YYYY-MM-DD&to=YYYY-MM-DD 응답의 anomalies·days 를 읽지만 서버 응답은 access_logs 뿐, src/app/api/v2/operations/access-logs/route.ts:34), :123-135(옛 Firestore days[].docs[].data.events 모양을 그린다). 목록 조회 queryAccessLogs 는 src/server/operations/w4/audit.ts:51, from·to 를 그대로 ::timestamptz 로 비교해서 날짜만 오면 to 당일이 빠진다. 표 app.access_log 는 0001_init.sql:3280-3293(access_type 은 0046 app.record_access 가 READ·LIST 만 씀), app.audit_event 는 0001_init.sql:3263-3279, 내보내기 다운로드는 0038_company_export.sql:56-91 이 audit_event 에 action 'EXPORT_DOWNLOAD' 로 남긴다. 옛 이상징후 규칙은 src/lib/audit/accessLogSeal.ts:15-21(maxEventsPerDay 500, offHoursFrom 22, offHoursTo 7), :140-145 isOffHours(KST 토·일 전체, 22시 이후, 7시 이전) — 이 파일은 firebase-admin 을 import 하므로 서버 v2 코드에서 import 하지 않는다. v2 에는 결과 코드·대상 수·봉인 열이 없어 DENIED_REPEAT·OVERFLOW·SEAL_ISSUE 는 계산할 원천이 없다. 새 표 선례 0038_company_export.sql:2-42(열 직접 기재, owner cobil_owner, RLS enable·force, company 정책, grant, audit_mutation 트리거). 멱등은 defineRoute 가 POST 에 Idempotency-Key 를 요구한다. 권한 선례 src/app/api/v2/operations/privacy-requests/route.ts(GET read, POST manage). PG 시험 선례 tests/pg/w4_z_http.test.ts:28-35(initTestDb, createTestToken, makeReq)와 :93-122(operations 경로를 import 해서 직접 호출), 권한 행 모양 tests/pg/fixtures/pgr3_2_seed.ts:67-78. 새 표는 내보내기 자동 포함 대상이다(src/server/export/tableExporter.ts:7-24, 제외 목록에 access_log 만 있음) — 점검 결과는 회사 데이터라 내보내기에 포함되는 것이 맞으므로 tableExporter 는 바꾸지 않고 w5_export_company 를 verify 로 확인한다."
verify: "npm run check-i18n && npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr44_access_log_review.test.ts tests/pg/w4_z_http.test.ts tests/pg/pgr41_access_log_write.test.ts tests/pg/w5_export_company.test.ts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 2
prior_failure:
  - "화면만 v2 로 바꾸고 서버에 없는 검토 경로를 불렀으며, 화면 시험의 목이 없는 경로와 없는 응답 필드(anomalies·days)를 가짜로 만들어 통과시켰다."
  - "v2 응답에 없는 옛 Firestore 모양(days[].docs[].data.events)을 그대로 그리는 코드를 남겼다."
tests_checked: "access-logs 경로를 부르는 시험은 git grep 결과 tests/pg/w4_z_http.test.ts 와 화면 시험 audit_access_logs.ui.test.tsx 뿐이다. 새 표는 내보내기 자동 포함이라 w5_export_company 를 verify 에 넣었다. 사전 json 은 전체 vitest 로 확인한다."
open:
  - "DENIED_REPEAT·OVERFLOW·SEAL_ISSUE 는 v2 에 원천 열이 없어 이 계약에서 만들지 않는다(REPORT 남은 막음 표에 적는다). 검토 GET(이력 목록)은 화면이 쓰지 않아 만들지 않는다."
---

# PGR44-ZU1F — 접속기록 점검 v2 연결 보정

## 할 일 1 — 실패하는 PG 시험 먼저
새 파일 `tests/pg/pgr44_access_log_review.test.ts`. 준비는 `tests/pg/w4_z_http.test.ts:28-35` 와 같은 모양(initTestDb('pgr44zu1f'), createTestToken(env.seed.userAId, { aal: 'aal2' }), 관리자 Client)으로 한다. beforeAll 에서 관리자 연결로 아래를 넣는다.
- 권한: `tests/pg/fixtures/pgr3_2_seed.ts:67-78` 의 permission_grant 행 모양으로 회사 A 멤버 A 에게 `('read','access_log')` 와 `('manage','access_log')` 두 행.
- `app.access_log` 회사 A 행(request_id 는 아무 문자열, access_type 'READ', resource_type 'party_contact'):
  - 행위자 X(임의 uuid): `2026-11-03T10:00:00+09:00` 1건, `2026-11-03T23:30:00+09:00` 1건.
  - 행위자 Y(임의 uuid): `2026-11-04T10:00:00+09:00` 에 `generate_series(1,501)` 로 501건.
- `app.access_log` 회사 B 행: 행위자 X, `2026-11-03T11:00:00+09:00` 1건.
- `app.audit_event` 회사 A 행: actor_id X, action 'EXPORT_DOWNLOAD', resource_type 'company_export_job', request_id 아무 문자열, occurred_at `2026-11-05T12:00:00+09:00`.

it 블록(이름 그대로):
1. `'날짜 범위 조회는 KST 일자별 건수와 상태를 days 로 돌려준다'` — `GET /api/v2/operations/access-logs?from=2026-11-02&to=2026-11-08` 200. `days` 길이 7, 날짜 오름차순. `2026-11-03` 은 `{ date: '2026-11-03', count: 2, status: 'OK' }`(회사 B 행은 세지 않는다). `2026-11-02`(월) 은 count 0, status 'NO_RECORDS'. `2026-11-08`(일) 은 count 0, status 'EMPTY'. `2026-11-04` 는 count 501.
2. `'이상징후는 OFF_HOURS·HEAVY_ACCESS·DOWNLOAD 를 행위자·일자별로 돌려준다'` — 같은 응답의 `anomalies` 를 type·date·uid 순으로 정렬해서 다음과 정확히 같다(toEqual): `{ type: 'DOWNLOAD', date: '2026-11-05', uid: X, count: 1 }`, `{ type: 'HEAVY_ACCESS', date: '2026-11-04', uid: Y, count: 501 }`, `{ type: 'OFF_HOURS', date: '2026-11-03', uid: X, count: 1 }`. 행위자 X 의 HEAVY_ACCESS 는 없다.
3. `'날짜만 준 to 는 그날 끝까지 포함한다'` — `?from=2026-11-03&to=2026-11-03` 의 `access_logs` 에 회사 A 의 11-03 행 2건이 모두 있다(23:30 행 포함).
4. `'범위가 거꾸로이거나 92일을 넘으면 400 INVALID_RANGE'` — `from=2026-11-08&to=2026-11-02` 와 `from=2026-01-01&to=2026-11-02` 둘 다 400, 본문 code 'INVALID_RANGE'.
5. `'from·to 가 없으면 days·anomalies 는 빈 배열이고 목록은 그대로'` — 쿼리 없이 200, `days` `[]`, `anomalies` `[]`, `access_logs` 는 배열.
6. `'점검 결과 POST 는 access_log_review 1행을 만든다'` — `POST /api/v2/operations/access-log-reviews`, Idempotency-Key 헤더, 본문 `{ period: { from: '2026-11-02', to: '2026-11-08' }, result: 'ISSUE_FOUND', note: '야간 조회 확인', findings: [{ type: 'OFF_HOURS', date: '2026-11-03', uid: X, count: 1 }] }` → 201. 관리자 연결 재조회 `SELECT company_id, period_from::text, period_to::text, result, note, findings, reviewed_by FROM app.access_log_review` 1행, company_id 회사 A, period_from '2026-11-02', result 'ISSUE_FOUND', findings 길이 1, reviewed_by not null.
7. `'같은 Idempotency-Key 재시도는 행을 하나만 만든다'` — 같은 키·같은 본문으로 두 번, 재조회 증가분 1.
8. `'ISSUE_FOUND 인데 note 가 비면 400 이고 행이 생기지 않는다'` — note `'  '`, 400, 증가분 0.
9. `'본문에 모르는 필드가 있으면 400 이고 행이 생기지 않는다'` — 본문에 `reviewed_by` 추가, 400, 증가분 0.
10. `'앱 롤은 access_log_review 를 고치거나 지울 수 없다'` — w4_z_http 가 쓰는 앱 롤 연결 방식으로 회사 설정 후, note 를 바꾸는 UPDATE 문과 행을 지우는 DELETE 문이 각각 SQLSTATE 42501 로 거부된다.
11. `'manage 권한이 없으면 403 이고 행이 생기지 않는다'` — 관리자 연결로 멤버 A 의 `('manage','access_log')` 권한 행에 `cancelled_at = now()` 를 넣은 뒤 POST, 403, 증가분 0(이 블록은 파일 마지막에 둔다).
경로는 `src/app/api/v2/operations/access-logs/route.ts` 의 GET, `src/app/api/v2/operations/access-log-reviews/route.ts` 의 POST 를 import 해서 `w4_z_http.test.ts:93-122` 처럼 직접 부른다. REPORT 에 수정 전 실패 출력 한 줄을 붙인다.

## 할 일 2 — 마이그레이션
새 파일 `db/migrations/0047_access_log_review.sql`:
```sql
-- 0047_access_log_review.sql: 접속기록 정기 점검 결과(개인정보 안전성 확보조치 기준 제8조). 추가만 가능.
create table if not exists app.access_log_review (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  branch_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  period_from date not null,
  period_to date not null,
  result text not null check (result in ('OK', 'ISSUE_FOUND')),
  note text not null default '' check (char_length(note) <= 500),
  findings jsonb not null default '[]'::jsonb check (jsonb_typeof(findings) = 'array'),
  reviewed_by uuid not null default app.current_actor_id(),
  reviewed_at timestamptz not null default clock_timestamp(),
  check (period_to >= period_from),
  check (result = 'OK' or char_length(btrim(note)) > 0)
);

create index if not exists idx_access_log_review_company_period
  on app.access_log_review (company_id, period_from desc);

alter table app.access_log_review owner to cobil_owner;
alter table app.access_log_review enable row level security;
alter table app.access_log_review force row level security;

drop policy if exists access_log_review_scope on app.access_log_review;
create policy access_log_review_scope on app.access_log_review
  using (company_id = app.current_company_id())
  with check (company_id = app.current_company_id());

revoke all on app.access_log_review from cobil_app;
grant select, insert on app.access_log_review to cobil_app;

drop trigger if exists audit_mutation on app.access_log_review;
create trigger audit_mutation
  after insert or update or delete on app.access_log_review
  for each row execute function app.record_audit_event();
```
`app.uuidv7`·`app.current_actor_id`·`app.current_company_id`·`app.record_audit_event` 이름은 0038_company_export.sql 과 0001_init.sql 에 있는 그대로다. 0038 의 열 기본값과 다르면 0038 쪽을 따르고 REPORT 에 줄 번호를 적는다.

## 할 일 3 — 서버
`src/server/operations/w4/accessLogSummary.ts` 새 파일:
- 상수 `ACCESS_ANOMALY_RULES = { heavyEventsPerDay: 500, offHoursFrom: 22, offHoursTo: 7 } as const` 와 주석 한 줄 `// src/lib/audit/accessLogSeal.ts:15-21 과 같은 값 — 그 파일은 firebase-admin 을 import 해서 여기서 import 하지 않는다`.
- `export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;`
- `export function validateDateRange(from: string, to: string): void` — 둘 중 하나라도 DATE_ONLY 가 아니거나, to < from 이거나, 일수(to - from + 1) 가 92 를 넘으면 `throw new HttpError(400, 'INVALID_RANGE', '조회 기간이 올바르지 않습니다')`. HttpError 는 privacy-requests 서버 코드가 import 하는 모듈과 같은 곳에서 import.
- `export async function summarizeAccessLogs(client, companyId: string, from: string, to: string): Promise<{ days: { date: string; count: number; status: 'OK' | 'NO_RECORDS' | 'EMPTY' }[]; anomalies: { type: 'OFF_HOURS' | 'HEAVY_ACCESS' | 'DOWNLOAD'; date: string; uid: string | null; count: number }[] }>`
  - KST 일자는 SQL 에서 `(occurred_at at time zone 'Asia/Seoul')::date` 로 낸다. 범위 조건은 `occurred_at >= ($2::date)::timestamp at time zone 'Asia/Seoul' and occurred_at < ($3::date + 1)::timestamp at time zone 'Asia/Seoul'`. 모든 쿼리에 `company_id = $1`.
  - days: `generate_series($2::date, $3::date, interval '1 day')` 에 app.access_log 일자별 건수를 left join. status 는 count > 0 이면 'OK'. count 0 이고 그 날짜가 KST 오늘보다 앞이며 월~금(isodow 1~5)이면 'NO_RECORDS'. 그 밖은 'EMPTY'. date 는 'YYYY-MM-DD' 문자열, count 는 number.
  - OFF_HOURS: app.access_log 를 actor_id·KST 일자로 묶어, KST 시각이 isodow 6·7 이거나 hour >= 22 이거나 hour < 7 인 건수 > 0 인 묶음마다 `{ type: 'OFF_HOURS', date, uid: actor_id, count }`.
  - HEAVY_ACCESS: 같은 묶음에서 전체 건수 > 500 이면 `{ type: 'HEAVY_ACCESS', date, uid, count }`.
  - DOWNLOAD: app.audit_event 에서 `action = 'EXPORT_DOWNLOAD'` 를 actor_id·KST 일자로 묶어 `{ type: 'DOWNLOAD', date, uid, count }`.
  - 결과 anomalies 는 date 오름차순, 같은 날은 type, uid 순.
- `export function toKstRangeBounds(from?: string, to?: string)` — from 이 DATE_ONLY 면 `${from}T00:00:00+09:00`, to 가 DATE_ONLY 면 `${to}T23:59:59.999+09:00`, 아니면 받은 값 그대로 돌려준다.

`src/app/api/v2/operations/access-logs/route.ts`: handler 에서
- 쿼리의 from·to 를 `toKstRangeBounds` 로 바꿔 queryAccessLogs 에 넘긴다.
- 원래 from·to 문자열이 둘 다 있으면 `validateDateRange(from, to)` 를 하고, `summarizeAccessLogs` 결과를 응답에 넣는다.
- 둘 다 없거나 하나만 있으면 목록 필터에만 쓰고 `days: []`, `anomalies: []`. 응답은 `{ access_logs, days, anomalies }`.
- action·resourceType(read, access_log)은 그대로 둔다.

`src/server/operations/w4/accessLogReview.ts` 새 파일:
- `accessLogReviewSchema = z.object({ period: z.object({ from: z.string().regex(DATE_ONLY), to: z.string().regex(DATE_ONLY) }).strict(), result: z.enum(['OK', 'ISSUE_FOUND']), note: z.string().max(500).default(''), findings: z.array(z.object({ type: z.enum(['DOWNLOAD','OFF_HOURS','HEAVY_ACCESS','DENIED_REPEAT','OVERFLOW','SEAL_ISSUE']), date: z.string().regex(DATE_ONLY), uid: z.string().nullable().optional(), count: z.number().int().nonnegative().optional(), detail: z.union([z.string(), z.number()]).optional() }).strict()).max(200).default([]) }).strict()` 에 `.superRefine` 로 ISSUE_FOUND 인데 `note.trim()` 이 비면 오류(경로 ['note']).
- `createAccessLogReview(ctx)` — `validateDateRange(input.period.from, input.period.to)` 뒤 `INSERT INTO app.access_log_review (company_id, branch_id, created_by, period_from, period_to, result, note, findings) VALUES ($1, $2, app.current_actor_id(), $3::date, $4::date, $5, $6, $7::jsonb) RETURNING id, period_from::text, period_to::text, result, note, findings, reviewed_by, reviewed_at`. branch_id 는 ctx.branchId ?? null, findings 는 JSON.stringify. 반환 `{ access_log_review: row }`.

`src/app/api/v2/operations/access-log-reviews/route.ts` 새 파일: privacy-requests/route.ts 의 POST 모양으로 `export const POST = defineRoute({ method: 'POST', action: 'manage', resourceType: 'access_log', schema: accessLogReviewSchema, successStatus: 201, handler: createAccessLogReview })`. GET 은 만들지 않는다.

## 할 일 4 — 화면
`AccessLogsContent.tsx`:
- :123-135 의 `days.flatMap(... day.docs ...)` 블록(옛 Firestore 모양)을 지운다. 표 본문은 `accessLogs.map` 만 남는다. 빈 표 조건(:147)은 `accessLogs.length === 0` 으로 바꾼다.
- 제목 `t('일자별 봉인 상태')` 를 `t('일자별 기록 상태')` 로 바꾼다(v2 에는 봉인이 없다).
- 일자 칸 색: `d.status === 'OK'` 초록(기존 클래스), `d.status === 'NO_RECORDS'` 빨강(기존 빨강 클래스), 그 밖은 기존 회색 클래스. 칸 둘째 줄 `{d.status}` 를 `{d.status === 'NO_RECORDS' ? t('기록 없음') : d.count}` 로 바꾼다.
- 표 머리 `t('정보주체 수')` 를 `t('대상 ID')` 로 바꾼다(그 열은 resource_id 를 보여준다).
`AccessLogReviewPanel.tsx`: 경로와 본문은 할 일 3 서버와 이미 맞는다. :25-28 의 ISSUE_FOUND note 검사가 `note` 그대로를 보면 `note.trim()` 기준으로 바꾼다. 그 밖은 바꾸지 않는다.

## 할 일 5 — 화면 시험과 사전
`audit_access_logs.ui.test.tsx`:
- access-logs 목 응답의 `days` 를 v2 모양 `[{ date: '2026-11-03', count: 2, status: 'OK' }, { date: '2026-11-02', count: 0, status: 'NO_RECORDS' }]` 로 바꾼다(docs 제거). `anomalies` 는 `[{ type: 'OFF_HOURS', date: '2026-11-03', uid: 'u-x', count: 1 }]` 로 바꾼다.
- :140 블록에 단언을 추가한다. 기존 단언은 지우지 않는다.
  - '일자별 기록 상태' 와 '기록 없음' 텍스트가 보인다.
  - '이상징후 발견' 이 보인다.
  - 검토 POST 본문을 JSON 파싱한 `findings` 가 위 anomalies 목과 toEqual 이다.
- access-log-reviews 목은 201 과 `{ access_log_review: { id: 'r1' } }` 를 돌려준다.
사전: `일자별 기록 상태`, `기록 없음`, `대상 ID` 를 ko.json 에 `"키": "키"` 로 넣는다. en 은 `Daily record status`·`No records`·`Target ID`, ja 는 `日別記録状況`·`記録なし`·`対象ID`, zh 는 `每日记录状态`·`无记录`·`对象ID`. 위치는 파일 끝 `}` 앞, 2칸 들여쓰기, BOM 없음. 쓰기는 node fs.writeFileSync(utf8)로 한다. 이미 있는 키는 건드리지 않는다.

## 보고
`REPORT_PGR44-ZU1F.md` 에 아래를 적는다.
- 할 일 1 의 수정 전 실패 출력 한 줄.
- 수정 후 PG 시험 파일별 통과 건수 줄과 화면 시험 통과 건수 줄.
- `git grep -n "\.docs\b\|UNSEALED\|봉인" -- "src/app/[lang]/settings/access-logs"` 출력. 0줄이어야 한다.
- verify 각 명령의 exit code.
- 남은 막음 표: DENIED_REPEAT·OVERFLOW·SEAL_ISSUE 는 v2 원천 열이 없어 계산하지 않음.

## 금지
- 화면이 v2 실패 때 옛 `/api/audit/*` 경로로 넘어가는 대체 경로 금지.
- 옛 `src/app/api/audit/access-log-reviews/route.ts`·`src/lib/audit/accessLogSeal.ts` 수정·삭제 금지. 서버 v2 코드에서 accessLogSeal.ts:15-21 상수를 import 하지 말고 할 일 3 처럼 값을 옮겨 적는다.
- `src/server/export/tableExporter.ts:7-11` 제외 목록 수정 금지.
- days·anomalies 를 화면이나 서버에서 고정값·빈 배열로 꾸며 시험만 통과시키는 것 금지(from·to 가 둘 다 있으면 반드시 SQL 로 계산).
- anomalies 를 목록 페이지(limit 50) 행만으로 계산하는 것 금지 — 범위 전체 SQL 집계로.
- access_log_review 에 cobil_app UPDATE·DELETE 권한 부여 금지, access_log 권한 변경 금지.
- 검토 POST 권한을 read 로 낮추거나 action·resourceType 을 빼는 것 금지.
- 기존 시험(w4_z_http, pgr41_access_log_write, w5_export_company, audit_access_logs 의 :172·:182 블록)의 it 블록 삭제나 단언 완화, skip 금지. 시험 안에서 ALTER·CREATE 금지.
- 0001~0046 마이그레이션 수정 금지. 기준선·하네스 스크립트·tableExporter 수정 금지.
- owns 밖 수정 금지. 커밋하지 않는다.
