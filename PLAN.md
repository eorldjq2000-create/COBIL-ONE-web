---
intent: "PGR50-ALOG — 데이터 반출 다운로드 2경로가 개인정보 접속기록(app.access_log)에 DOWNLOAD 1행을 남기게 한다. 지금 app.record_access 는 READ·LIST 만 받아 반출 다운로드가 접속기록에 남지 않는다."
risk: medium
owns:
  - db/migrations/0049_access_log_download.sql
  - src/server/audit/recordAccess.ts
  - src/app/api/v2/exports/[id]/download/route.ts
  - src/app/api/v2/exports/company/[id]/download/route.ts
  - tests/pg/pgr50_access_log_download.test.ts
  - REPORT_PGR50_ALOG.md
owns_source: "새 파일 3개(0049 마이그레이션·시험·보고서)는 이 계약이 만든다. 기존 파일 수정은 recordAccess.ts 에 함수 1개 추가, 다운로드 라우트 2개에 import 1줄과 호출 1줄씩."
tests_checked: "recordAccess.ts 를 import 하는 곳은 src/app/api/v2/r 아래 라우트뿐이고 기존 함수는 바꾸지 않는다. 다운로드 라우트 2개를 부르는 시험은 tests/pg/pgr2c_export.test.ts 와 tests/pg/w5_export_company.test.ts 이며 둘 다 verify 에 있다. app.record_access 를 직접 시험하는 tests/pg/pgr41_access_log_write.test.ts 도 verify 에 있다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr50_access_log_download.test.ts tests/pg/pgr41_access_log_write.test.ts tests/pg/pgr2c_export.test.ts tests/pg/w5_export_company.test.ts && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR50-ALOG 반출 다운로드 접속기록

## 확정 사실 (조사 끝 — 다시 조사하지 말 것)
- `db/migrations/0046_access_log_write.sql`: `app.record_access(p_access_type text, p_resource_type text, p_resource_id uuid)` SECURITY DEFINER. 본문 첫 검사에서 `p_access_type not in ('READ','LIST')` 이면 errcode 22023 예외, 회사 문맥이 없으면 42501. 파일 끝에 `revoke all ... from public;` 과 `grant execute ... to cobil_app;`.
- 마지막 마이그레이션은 0047. 새 파일 이름은 `0049_access_log_download.sql` 이다(0048 은 다른 레인 결제 계약 자리 — 0048 파일을 만들지 마라).
- `app.access_log.access_type` 은 CHECK 제약이 없다(0001_init.sql 3280~3292). 테이블은 고치지 않는다.
- `src/server/audit/recordAccess.ts`: `recordAccessIfPersonal(client, table, resourceType, accessType: 'READ'|'LIST', resourceId)` — 그대로 둔다.
- `src/app/api/v2/exports/[id]/download/route.ts`(72줄): handler 마지막 문장이 `return exportData;`. 그 앞에 404·410·409 를 던지는 상태 검사와 상태 UPDATE 가 있다.
- `src/app/api/v2/exports/company/[id]/download/route.ts`(100줄): handler 안에서 `SELECT app.log_company_export_download($1, $2)` 를 부른 바로 뒤 64줄 `return { export_job: job };`.
- 두 라우트 모두 defineRoute 트랜잭션의 `client`(RouteContext) 를 쓰고, 회사·회원 문맥은 이미 설정돼 있다.

## §0 실패하는 시험 먼저 (할 일 1번) — `tests/pg/pgr50_access_log_download.test.ts` (새 파일, 200줄 이하)
- 준비: `tests/pg/pgr2c_export.test.ts` 의 beforeAll/afterAll(DB 생성·migrate·seed), tokenA(aal2), makePostReq(52줄)·makeGetReq(64줄) 를 복사한다. 회사 반출은 `tests/pg/w5_export_company.test.ts` 의 362줄 다운로드 감사 시험이 쓰는 준비(관리자 토큰, 작업 생성 → DONE 만들기)를 복사한다. 행 수 조회는 관리자 연결로 한다(`tests/pg/pgr41_access_log_write.test.ts` 의 withAdmin·countRows 방식).
- 시험 이름과 단언:
  1. `반출 다운로드 1회는 DOWNLOAD 접속기록 1행을 남긴다`: POST /api/v2/exports(tables ['item']) 로 작업 생성 → GET download 200 → `SELECT count(*) FROM app.access_log WHERE access_type='DOWNLOAD' AND resource_type='data_export' AND resource_id=$작업id` = 1, 그 행의 actor_id 는 null 아님.
  2. `같은 반출을 두 번 내려받으면 DOWNLOAD 2행`: 두 번째 GET 200 뒤 count = 2.
  3. `없는 작업 다운로드(404)는 DOWNLOAD 행을 남기지 않는다`: 임의 uuid 로 GET → 404, `resource_id=그 uuid` 인 DOWNLOAD count = 0.
  4. `만료된 작업 다운로드(410)는 DOWNLOAD 행을 남기지 않는다`: 새 작업을 만들고 관리자 연결로 expires_at 을 과거로 UPDATE → GET → 410, 그 작업의 DOWNLOAD count = 0.
  5. `회사 반출 다운로드도 DOWNLOAD 1행을 남긴다`: DONE 회사 반출 작업 → GET company download 200 → `resource_type='company_export' AND resource_id=작업id` 인 DOWNLOAD count = 1.
  6. `record_access 는 READ·LIST·DOWNLOAD 밖의 값을 여전히 거부한다`: 시험 1과 같은 요청 문맥이 아닌 관리자 연결에서 `set_config` 로 회사 문맥(pgr41 시험이 쓰는 방식 그대로)을 잡고 `SELECT app.record_access('FOO','x',null)` → SQLSTATE 22023.
- 이 파일을 먼저 만들어 돌리고 1·2·5 가 실패하는 것을 확인한 다음 §1~§3 을 한다.

## §1 `db/migrations/0049_access_log_download.sql` (새 파일)
- 0046 의 `create or replace function app.record_access(...)` 본문을 그대로 옮기고, 접근 유형 검사만 `not in ('READ', 'LIST', 'DOWNLOAD')` 로 바꾼다. security definer, search_path 설정, 42501 검사, insert 열 목록은 0046 과 한 글자도 다르지 않게 둔다.
- 끝에 0046 과 같은 revoke/grant 두 줄을 다시 쓴다.

## §2 `src/server/audit/recordAccess.ts` — 함수 1개 추가
```ts
export async function recordDownload(client: PoolClient, resourceType: string, resourceId: string): Promise<void> {
  await client.query('SELECT app.record_access($1, $2, $3)', ['DOWNLOAD', resourceType, resourceId]);
}
```
- PoolClient 타입은 이 파일이 이미 쓰는 import 를 재사용한다. 기존 함수는 건드리지 않는다.

## §3 다운로드 라우트 2개
- `src/app/api/v2/exports/[id]/download/route.ts`: `import { recordDownload } from '@/server/audit/recordAccess';` 추가. `return exportData;` 바로 앞에 `await recordDownload(client, 'data_export', exportId);` (exportId 는 이 handler 가 이미 쓰는 작업 id 변수 이름을 그대로 쓴다).
- `src/app/api/v2/exports/company/[id]/download/route.ts`: 같은 import. `log_company_export_download` 호출 뒤, `return { export_job: job };` 바로 앞에 `await recordDownload(client, 'company_export', exportId);`.

## §4 완료 보고 — `REPORT_PGR50_ALOG.md`
- 바꾼 파일:줄, 시험 6개의 처음 실패 → 통과 기록, verify 명령 출력 마지막 20줄.

## §5 금지 (이름으로)
- 0046·0047 마이그레이션 수정 금지, 0048 파일 생성 금지.
- access_log 테이블 변경·CHECK 추가 금지. pgr41·pgr2c·w5 시험 파일 수정 금지.
- recordDownload 호출을 try/catch 로 감싸 실패를 삼키기 금지(기록이 실패하면 다운로드도 실패해야 한다).
- 404·409·410 검사보다 앞에 recordDownload 를 두기 금지.
- 시험 단언 완화(toBe → toBeDefined, 기대값 변경)·skip·only 금지. 새 eslint 경고 추가 금지(경고 래칫 220).
- 커밋·push 금지.
- 손대지 말 줄: db/migrations/0046_access_log_write.sql:1 이하 전체, src/server/audit/recordAccess.ts:4 recordAccessIfPersonal.
