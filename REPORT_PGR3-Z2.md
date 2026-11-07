# PGR3-Z2 도메인 등록 통합과 CX5 보정 실행 보고

## 상태와 범위

- 코드와 신규 시험을 반영했으나 **계약 verify는 미통과**다. 전체 검증 통과나 작업 완료를 선언하지 않는다.
- 작업 위치: `C:/tmp/pgr3-zb`, 브랜치 `rebuild/pgr3-zb`, 비교 기준 `9ce1422c`.
- 최초 `git status --short`에서 남아 있던 소스 5개 수정과 신규 시험 2개를 읽고 이어 사용했다. 누락된 숨김 열 2건을 재현한 뒤 보정했다.
- 최초부터 있던 `PLAN.md` 수정, `.handoff-snapshot.json`, `_prev_REPORT_PGR3-Z2.md`는 변경하지 않았다.
- 사용자 최신 지시를 적용하여 커밋·push·배포·전체 하네스·npm install·하위 에이전트·금고 접근은 실행하지 않았다. 모든 시험은 포그라운드 실행이다.
- 한글 파일은 편집 도구로 작성했다. 변경 파일은 BOM 없이 저장했으며 기존 시험 수정·삭제는 없다.

## 변경 파일 (모두 owns 안)

| 파일 | 최종 변경 |
| --- | --- |
| `src/server/resources/registry.ts` | 같은 이름과 같은 객체(`===`)의 재등록만 허용, 다른 객체는 기존 오류 유지 |
| `src/server/resources/index.ts` | master 포함 도메인 집계 배열 10개를 파일 이름 순으로 등록 |
| `src/server/resources/domains/groupware_service_board.ts` | calendar-events는 TENTATIVE에서만 수정, meetings는 readOnly 및 cancellable false |
| `src/server/resources/domains/inventory_logistics_parcel.ts` | 깨진 주석 복구, freight-costs는 ESTIMATED에서만 수정 |
| `src/server/resources/domains/sales_purchase_trade.ts` | source_hash 유지, extracted_fields 숨김 |
| `src/server/resources/domains/hr_approval_hr3.ts` | calculation_base_json 숨김 |
| `src/server/resources/domains/master2_crm.ts` | normalized_email 숨김 |
| `tests/pg/pgr3_z_registry.test.ts` | 재등록 정책, 전체 등록·지도 대조·목록 API·29절 readOnly 시험 |
| `tests/pg/pgr3_z_fixes.test.ts` | 확정 상태 PATCH 차단과 쓰기 0, 초기 상태 수정 허용, meetings 쓰기 차단, 숨김 열 응답 시험 |
| `_prod_batches/PGR3-Z2/COMMIT_MSG.txt` | 커밋 제안 문안만 저장 |
| `REPORT_PGR3-Z2.md` | 실행 결과와 남은 검증 충돌 기록 |

수주 배송지·거래처 주소 열, types·sql·redact, 지정 밖 도메인과 기존 시험은 수정하지 않았다.

## 등록 결과와 NOT_REGISTERED

- 실제 등록 자원 **232개**, 고유 이름 **232개**, 고유 테이블 **232개**다. 이름·테이블 중복은 각각 0개다.
- `01_domain_map.md`의 2~31절 `- 테이블:` 줄을 파싱한 테이블 집합과 등록 테이블 집합이 일치한다.
- `NOT_REGISTERED = []`: 미등록 테이블과 제외 사유는 없다.
- `REPORT_PGR3-1.md:4` 및 `:8`의 party·item 제외 사유는 기존 master 등록이며, 통합 집합에는 둘 다 포함된다.
- 빈 B회사로 232개 자원의 목록 Route Handler를 실제 PostgreSQL과 연결하여 직접 호출했다. 모두 HTTP 200과 빈 rows를 반환했다.
- 29절 자원 13개는 모두 readOnly다.

## 시험 순서와 실제 검증 결과

PowerShell의 `npx.cmd --no-install`을 사용했다. Vitest는 `--configLoader native --no-cache`를 지정했고, 타입 검사는 `--incremental false`로 빌드 정보 저장을 막았다.

| 실행 명령 | 결과 | exit |
| --- | --- | ---: |
| `npx.cmd --no-install vitest run -c vitest.pg.config.mts --configLoader native --no-cache tests/pg/pgr3_z_registry.test.ts tests/pg/pgr3_z_fixes.test.ts` (보정 전) | 14 통과, 숨김 열 2건 실패. severance-pay 계산 근거와 CRM 이메일의 단건 응답 노출 재현 | 1 |
| 위 신규 시험 명령 (숨김 설정 보정 후) | 2개 파일, **16개 시험 통과** | 0 |
| `npx.cmd --no-install tsc --noEmit -p . --incremental false` | 기본 힙에서 `Zone Allocation failed - process out of memory` | 1 |
| `$env:NODE_OPTIONS = '--max-old-space-size=8192'; npx.cmd --no-install tsc --noEmit -p . --incremental false` | 타입 검사 통과 | 0 |
| `npx.cmd --no-install vitest run -c vitest.pg.config.mts --configLoader native --no-cache` | 원문 요약: 12 failed / 83 passed (96 files), 4 failed / 346 passed / 26 skipped (379 tests), worker error 1건 | 1 |
| `node scripts/harness/line-guard.mjs` | 200줄 초과 0 / 기준선 0 | 0 |
| `npx.cmd --no-install eslint src/server tests/pg --max-warnings=0` | 기존 시험의 userId 경고 3건, 오류 0건 | 1 |
| `npx.cmd --no-install eslint src/server/resources/index.ts src/server/resources/registry.ts src/server/resources/domains/groupware_service_board.ts src/server/resources/domains/sales_purchase_trade.ts src/server/resources/domains/hr_approval_hr3.ts src/server/resources/domains/master2_crm.ts src/server/resources/domains/inventory_logistics_parcel.ts tests/pg/pgr3_z_registry.test.ts tests/pg/pgr3_z_fixes.test.ts --max-warnings=0` | 변경 소스·시험 9개 경고·오류 0 | 0 |
| `node scripts/harness/error-leak-guard.mjs` | 94 / 기준선 94 | 0 |
| `node scripts/harness/route-params-guard.mjs` | 198개 동적 라우트, 58 / 기준선 58 | 0 |
| `git diff 9ce1422c -- src`의 리터럴 `???` 포함 줄 수가 0인지 검사 | Node로 동일 의미 검사. 삭제된 옛 주석 1줄이 일치하여 실패 | 1 |
| `git diff --name-only --diff-filter=MD 9ce1422c -- tests/pg` 결과가 비었는지 검사 | Node로 동일 의미 검사. 기존 시험 수정·삭제 0 | 0 |
| `git diff --check` | 공백 오류 없음 | 0 |

신규 시험은 업무 행·감사 이벤트·outbox의 전후 상태를 비교하여 확정 상태 PATCH 및 meetings 쓰기 거부 때 쓰기 0을 검증한다. 숨김 시험은 실제 DB에 값을 넣고 원문 보존과 단건·목록 응답의 키 누락을 확인한다. 초기 상태 PATCH 200도 함께 검증한다.

일부 CLI 최초 호출은 `helper_unknown_error: setup refresh had errors`로 프로세스 생성에 실패했다. 해당 명령은 다시 실행했으며, 위 표에는 실제 실행 결과를 기록했다.

## 동시 갱신 오류 파일의 허용된 1회 재실행

전체 PG 실행에서 아래 8개 파일은 `0001_init.sql: tuple concurrently updated`로 초기화에 실패했다. 계약대로 각 파일만 한 번씩 순차 실행했다.

각 행의 실제 명령은 `npx.cmd --no-install vitest run -c vitest.pg.config.mts --configLoader native --no-cache <파일>`이다.

| 파일 | 재실행 결과 | exit |
| --- | --- | ---: |
| `tests/pg/concurrency.test.ts` | 2 통과 | 0 |
| `tests/pg/pgr2a_approvals.test.ts` | 5 통과 | 0 |
| `tests/pg/pgr2a_read_core.test.ts` | 2 통과 | 0 |
| `tests/pg/pgr2a_sessions_core.test.ts` | 4 통과 | 0 |
| `tests/pg/pgr2a_sessions_race.test.ts` | 3 통과 | 0 |
| `tests/pg/pgr2c_sales_order_limit.test.ts` | 2 통과 | 0 |
| `tests/pg/pgr3_0b_readonly.test.ts` | 5 통과 | 0 |
| `tests/pg/precision.test.ts` | 3 통과 | 0 |

재실행 배치도 exit 0이다. 이 결과로 최초 전체 실행의 실패 요약을 통과로 바꾸지 않는다.

## 남은 검증 충돌과 범위 밖 미수정 사항

1. `tests/pg/pgr3_0_registry.test.ts:39`, `tests/pg/pgr3_6_registry.test.ts:40`, `tests/pg/pgr3_9_registry.test.ts:64`는 같은 객체 재등록에도 예외를 요구한다. 계약 1단계의 동일 객체 재등록 성공과 양립하지 않는다. 다른 객체의 같은 이름 거부는 신규 시험에서 유지했다.
2. `tests/pg/pgr3_8_registry.test.ts:165`는 meetings가 없는 기존 readOnly 9개 목록을 요구한다. 계약 5b를 적용하면 meeting을 포함한 10개가 되어 실패한다.
3. `tests/pg/pgr2c_auth_expired.test.ts:38`, `:41`, `:49`의 기존 userId 경고 때문에 지정 ESLint 범위가 실패한다. 파일은 owns 밖이므로 수정하거나 경고를 억제하지 않았다.
4. 계약의 diff 검사는 삭제 줄도 센다. 실제 일치 내용은 `-// ??? ?? 8? ? ???????????? (3? ???)` 한 줄이다. 현재 src/server의 해당 패턴은 0건이다. 주석을 복구하면서 삭제 줄까지 0건으로 만들 수는 없어, 검증식이나 Git 설정을 바꾸지 않았다.
5. 전체 PG 실행에 `Worker exited unexpectedly` 1건이 있다. 출력에서 원인과 대상 파일은 **미확인**이다. 타입 검사 OOM과 같은 원인이라고 단정하지 않았고, 전체 실행 통과로 보고하지 않는다.

계약의 코드·신규 시험·보고서 항목은 반영했다. 미충족 항목은 위 전체 verify 통과 조건이며, 기존 시험 수정 금지와 owns 경계를 지켜 남겼다.

## 전체 PostgreSQL verify 출력 끝 20줄 (원문)

```text
Error: [vitest-pool]: Worker forks emitted error.
 ❯ EventEmitter.onTaskError ../rv-auda/node_modules/vitest/dist/chunks/cli-api.B0Pz1_R7.js:3526:21
 ❯ EventEmitter.emit node:events:509:20
 ❯ ChildProcess.emitUnexpectedExit ../rv-auda/node_modules/vitest/dist/chunks/cli-api.B0Pz1_R7.js:3092:22
 ❯ ChildProcess.emit node:events:509:20
 ❯ ChildProcess._handle.onexit node:internal/child_process:294:12

Caused by: Error: Worker exited unexpectedly
 ❯ ChildProcess.emitUnexpectedExit ../rv-auda/node_modules/vitest/dist/chunks/cli-api.B0Pz1_R7.js:3090:33
 ❯ ChildProcess.emit node:events:509:20
 ❯ ChildProcess._handle.onexit node:internal/child_process:294:12

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯


 Test Files  12 failed | 83 passed (96)
      Tests  4 failed | 346 passed | 26 skipped (379)
     Errors  1 error
   Start at  11:44:47
   Duration  256.92s (transform 2.37s, setup 0ms, import 28.66s, tests 192.56s, environment 9ms)
```

커밋 제안 메시지: `feat(resources): PGR3-Z2 도메인 등록 통합과 검수 보정`
