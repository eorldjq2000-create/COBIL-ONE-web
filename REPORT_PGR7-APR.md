# REPORT_PGR7-APR: 2차 보완 구현 및 검증

검증일: 2026-11-08 KST. PLAN.md의 `attempt: 2`, `bundle_fix` 1~5를 이행했다.
기존 결과를 먼저 확인했으며, 구현 변경은 5번의 금액 필수화·MEMBER 회사 검증에 한정했다.
시험은 모두 포그라운드에서 실행했다. 커밋·push·배포·npm install·전체 하네스는 실행하지 않았다.

## 1. 변경 내용

- ALL: 승인자 B·C 2명을 확인하고 첫 승인 뒤 IN_PROGRESS·다른 승인자 ACTIVE·다음 단계 WAITING, 두 번째 승인 뒤 다음 단계 ACTIVE를 DB와 inbox로 검증한다.
- 회수: B→C 2단계 정의에서 B 승인 후에도 IN_PROGRESS임을 확인한 뒤 409 / CANNOT_WITHDRAW_AFTER_APPROVAL 및 인스턴스·단계·행위 전체 불변을 검증한다.
- 범용 상태 변경: 실제 PATCH는 400 / VALIDATION_ERROR, transition은 400 / TRANSITION_NOT_ALLOWED를 단언하고 각각 DB 전체 상태를 재조회한다.
- parity: 단일 ALL·2인 ALL·2인 ANY의 동일 결재선을 submit/act로 진행한다. 독립적으로 갱신한 옛 형식과 DB의 진행률·inbox 처리 가능자를 10개 시점에서 대조한다.
- 상신: amount_krw를 필수로 하고 0원 기본값을 제거했다. MEMBER는 회사 ID와 멤버 ID로 조회하고 없으면 400 / MEMBER_NOT_FOUND로 거부한다.
- 금액 누락·null 거부, 숫자/문자열 0원 허용, 타사/미존재 MEMBER 거부 및 앞 단계까지 생성된 부분 상태·멱등 레코드 롤백을 검증한다.
- 긴 시험 파일은 역할별로 분리했다. 기존 보안·동시 승인·ANY·QUORUM·병렬 그룹·위임 시험의 단언은 유지했다.

## 2. 파일 목록

모든 편집은 owns 안이다. 아래 '유지'는 이전 실행 산출물을 재사용했으며 이번에는 편집하지 않았다는 뜻이다.

| 파일 | 이번 작업 | 줄 수 |
| --- | --- | ---: |
| `db/migrations/0021_approval.sql` | 유지 | 46 |
| `src/server/resources/domains/hr_approval_appr.ts` | 유지(transitions만 빈 객체) | 159 |
| `src/server/engines/approval/types.ts` | 수정: 금액 필수 | 44 |
| `src/server/engines/approval/helpers.ts` | 수정: MEMBER 회사 조회·금액 필수 | 114 |
| `src/server/engines/approval/submit.ts` | 수정: 금액 기본값 제거 | 99 |
| `src/server/engines/approval/act.ts` | 유지 | 73 |
| `src/server/engines/approval/decision.ts` | 유지 | 186 |
| `src/server/engines/approval/inbox.ts` | 유지 | 28 |
| `src/server/engines/approval/approval.test.ts` | 수정: 금액 검증 보강 | 64 |
| `src/app/api/v2/engines/approval/submit/route.ts` | 유지 | 10 |
| `src/app/api/v2/engines/approval/act/route.ts` | 유지 | 10 |
| `src/app/api/v2/engines/approval/inbox/route.ts` | 유지 | 8 |
| `tests/pg/fixtures/pgr7_approval_fixtures.ts` | 수정: 실제 PATCH 호출 | 153 |
| `tests/pg/fixtures/pgr7_approval_scenarios.ts` | 신규: 정의 시드·DB 상태 조회 | 53 |
| `tests/pg/pgr7_approval_all.test.ts` | 분리·보강: 2인 ALL | 69 |
| `tests/pg/pgr7_approval_flow.test.ts` | ALL 시험 이동, 나머지 유지 | 184 |
| `tests/pg/pgr7_approval_edge.test.ts` | 회수·멱등·범용·parity 이동, 보안·경합 유지 | 99 |
| `tests/pg/pgr7_approval_withdraw.test.ts` | 분리·보강: 회수·멱등 | 69 |
| `tests/pg/pgr7_approval_generic.test.ts` | 분리·보강: PATCH·transition | 45 |
| `tests/pg/pgr7_approval_parity.test.ts` | 분리·보강: 실제 엔진 대조 | 133 |
| `tests/pg/pgr7_approval_submit.test.ts` | 신규: 금액·회사 소속 | 69 |
| `REPORT_PGR7-APR.md` | 갱신: 이번 실제 검증 결과 | — |

## 3. 선행 실패 재현

`npx.cmd vitest run -c vitest.pg.config.mts tests/pg/pgr7_approval_submit.test.ts --configLoader runner --no-cache --reporter verbose` → exit 1.
금액 누락·타사 MEMBER·미존재 MEMBER가 400 대신 200을 반환하는 것을 수정 전에 확인했다.

```text
 Test Files  1 failed (1)
      Tests  3 failed | 3 passed (6)
```

`npx.cmd vitest run src/server/engines/approval --configLoader runner --no-cache --reporter verbose` → exit 1.
수정 전 금액 undefined 검증은 true를 반환했다(기대 false).

```text
 Test Files  1 failed (1)
      Tests  1 failed | 6 passed (7)
```

## 4. verify 명령 및 최종 exit code

| 실제 실행 명령 | exit | 결과 |
| --- | ---: | --- |
| `npx.cmd tsc --noEmit -p .` | 0 | 출력 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts tests/pg/pgr7_approval_ --configLoader runner --no-cache --reporter verbose` | 0 | 7파일·19건 통과 |
| `npx.cmd vitest run src/server/engines/approval --configLoader runner --no-cache --reporter verbose` | 0 | 1파일·7건 통과 |
| `node scripts/harness/line-guard.mjs` | 0 | 기준선 0 유지 |
| `npx.cmd eslint "src/server/engines/approval/**/*.ts" "src/app/api/v2/engines/approval/**/*.ts" "tests/pg/**/*.ts" --max-warnings=0` | 0 | 출력 없음 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | 기준선 94 유지 |
| `node scripts/harness/route-params-guard.mjs` | 0 | 기준선 58 유지 |
| `node scripts/harness/kst-guard.mjs` | 0 | 통과 |
| `git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg` + 빈 결과 단언 | 0 | 기존 추적 시험 수정·삭제 없음 |

마지막 항목은 PowerShell에서 아래처럼 빈 결과를 단언했다(계약의 test -z와 동일).

```powershell
$changedTests = @(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg)
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($changedTests.Count -gt 0) { $changedTests; exit 1 }
```

환경 차이 및 중간 실패도 기록한다.

- 기본 npx 호출은 PowerShell 실행 정책으로 exit 1: npx.ps1 로드 불가. 이후 npx.cmd로 동일 CLI를 실행했다.
- 기본 Vitest 설정 로더는 공유 node_modules/.vite-temp 쓰기 EPERM으로 exit 1. 동일 설정·시험에 --configLoader runner --no-cache를 사용해 캐시 쓰기 없이 실행했다.
- 계약의 `npx.cmd eslint src/server/engines/approval src/app/api/v2/engines/approval tests/pg --ext .ts --max-warnings=0`은 exit 1: `Invalid option '--ext' - perhaps you meant '-c'?`. flat config가 지원하는 위 glob 명령으로 동일 범위를 검사했다.
- 첫 tsc는 시험의 0n 리터럴 때문에 exit 1 / TS2737이었다. 프로젝트 target에 맞춰 시험을 BigInt(0)로 바꾼 뒤 동일 명령이 exit 0이었다.
- Git은 C:/Users/cs376/.config/git/ignore 읽기 권한 경고를 출력했지만, diff 자체는 exit 0이고 파일명 출력은 비었다.

## 5. 최종 시험 출력 원문

PG 통합시험(19건):

```text
RUN  v4.1.12 A:/lanes/pgr7-apr

 ✓ tests/pg/pgr7_approval_flow.test.ts > PGR7-APR: Approval Engine Flow Tests > ANY completion rule: 한 명만 승인하면 단계가 완료되고 다른 결재자는 SKIPPED 된다 53ms
 ✓ tests/pg/pgr7_approval_flow.test.ts > PGR7-APR: Approval Engine Flow Tests > QUORUM rule: quorum_count 만큼 승인되어야 완료된다 36ms
 ✓ tests/pg/pgr7_approval_flow.test.ts > PGR7-APR: Approval Engine Flow Tests > 병렬 그룹 두 개가 모두 끝나야 다음 단계로 전진한다 67ms
 ✓ tests/pg/pgr7_approval_flow.test.ts > PGR7-APR: Approval Engine Flow Tests > 위임 기간 안이면 대리인에게 배정된다 25ms
 ✓ tests/pg/pgr7_approval_parity.test.ts > PGR7-APR: 엔진과 옛 lineHelpers parity > '단일 ALL': submit/act 각 시점의 처리 가능자와 진행률 대조 148ms
 ✓ tests/pg/pgr7_approval_parity.test.ts > PGR7-APR: 엔진과 옛 lineHelpers parity > '2인 ALL': submit/act 각 시점의 처리 가능자와 진행률 대조 145ms
 ✓ tests/pg/pgr7_approval_parity.test.ts > PGR7-APR: 엔진과 옛 lineHelpers parity > '2인 ANY': submit/act 각 시점의 처리 가능자와 진행률 대조 115ms
 ✓ tests/pg/pgr7_approval_edge.test.ts > PGR7-APR: Approval Engine Edge & Security Tests > 담당자 아닌 사람 act → 403 및 부수효과 0 48ms
 ✓ tests/pg/pgr7_approval_edge.test.ts > PGR7-APR: Approval Engine Edge & Security Tests > 동시 APPROVE 두 건(ANY 단계) → 단계 1번만 완료 36ms
 ✓ tests/pg/pgr7_approval_all.test.ts > PGR7-APR: ALL 다중 승인자 > ALL completion rule: 2명 모두 승인해야 다음 단계가 활성화된다 95ms
 ✓ tests/pg/pgr7_approval_withdraw.test.ts > PGR7-APR: 회수 및 멱등성 > 회수: 승인 전 가능, 첫 단계 승인 후 409 CANNOT_WITHDRAW_AFTER_APPROVAL 및 DB 불변 80ms
 ✓ tests/pg/pgr7_approval_withdraw.test.ts > PGR7-APR: 회수 및 멱등성 > 같은 멱등 키 재요청 → 같은 응답 19ms
 ✓ tests/pg/pgr7_approval_submit.test.ts > PGR7-APR: 상신 입력 및 MEMBER 회사 소속 > amount_krw 누락 → 400 VALIDATION_ERROR 및 DB 불변 11ms
 ✓ tests/pg/pgr7_approval_submit.test.ts > PGR7-APR: 상신 입력 및 MEMBER 회사 소속 > amount_krw null → 400 VALIDATION_ERROR 및 DB 불변 3ms
 ✓ tests/pg/pgr7_approval_submit.test.ts > PGR7-APR: 상신 입력 및 MEMBER 회사 소속 > 명시한 0원(0)과 같은 회사 MEMBER는 상신 가능 26ms
 ✓ tests/pg/pgr7_approval_submit.test.ts > PGR7-APR: 상신 입력 및 MEMBER 회사 소속 > 명시한 0원(0)과 같은 회사 MEMBER는 상신 가능 11ms
 ✓ tests/pg/pgr7_approval_submit.test.ts > PGR7-APR: 상신 입력 및 MEMBER 회사 소속 > MEMBER가 다른 회사이면 400 및 부분 상신 롤백 18ms
 ✓ tests/pg/pgr7_approval_submit.test.ts > PGR7-APR: 상신 입력 및 MEMBER 회사 소속 > MEMBER가 존재하지 않음이면 400 및 부분 상신 롤백 18ms
 ✓ tests/pg/pgr7_approval_generic.test.ts > PGR7-APR: 범용 상태 변경 차단 > 범용 PATCH → 400 VALIDATION_ERROR, transition → 400 TRANSITION_NOT_ALLOWED, DB 불변 49ms

 Test Files  7 passed (7)
      Tests  19 passed (19)
   Start at  03:36:50
   Duration  12.65s (transform 417ms, setup 0ms, import 2.24s, tests 9.28s, environment 1ms)
```

엔진 단위시험(7건):

```text
RUN  v4.1.12 A:/lanes/pgr7-apr

 ✓ src/server/engines/approval/approval.test.ts > Approval Engine Unit Tests > SubmitApprovalSchema: 정상 및 비정상 입력 검증 4ms
 ✓ src/server/engines/approval/approval.test.ts > Approval Engine Unit Tests > SubmitApprovalSchema: 금액 undefined 거부 0ms
 ✓ src/server/engines/approval/approval.test.ts > Approval Engine Unit Tests > SubmitApprovalSchema: 금액 null 거부 0ms
 ✓ src/server/engines/approval/approval.test.ts > Approval Engine Unit Tests > SubmitApprovalSchema: 명시한 금액 0 보존 0ms
 ✓ src/server/engines/approval/approval.test.ts > Approval Engine Unit Tests > SubmitApprovalSchema: 명시한 금액 0 보존 0ms
 ✓ src/server/engines/approval/approval.test.ts > Approval Engine Unit Tests > SubmitApprovalSchema: 명시한 금액 0n 보존 0ms
 ✓ src/server/engines/approval/approval.test.ts > Approval Engine Unit Tests > ActApprovalSchema: action 종류 및 uuid 검증 1ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  03:37:21
   Duration  372ms (transform 20ms, setup 0ms, import 142ms, tests 8ms, environment 0ms)
```

가드 출력 원문:

```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Route Params Guard] PASSED: Found 58 violations across 216 dynamic routes (within baseline 58).
[kst-guard] 실측치: A(toLocale)=81, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 81 (기준선 82)
```

## 6. 범위 및 남은 위험

- 이번에 수정한 파일은 보고서 포함 14개다. 기존 PLAN.md·마이그레이션·API 라우트·act/decision/inbox·자원 정의 및 실행 잔여물은 시작 시 해시와 동일하다.
- 7b17d13c에 있던 tests/pg 추적 파일은 수정·삭제하지 않았다. 이전 실행의 미추적 approval 시험을 보강하고 분리했다.
- 변경 파일은 UTF-8 BOM 없이 저장했다. 소유 코드·시험 파일은 모두 199줄 이하이며, 보고서도 200줄 미만으로 유지한다.
- `git diff --check`는 exit 0이다. 새 공통 check·enum 정의나 0001~0020·http·auth·db 수정은 없다.
- 남은 PLAN 항목은 없다. 사용자 지시로 전체 하네스는 실행하지 않았으므로 전체 19개 게이트 통과를 주장하지 않는다. 검증 범위는 위 명령에 한정된다.
- 기존 Error Leak Guard 94건 및 Route Params Guard 58건 기준선은 그대로다. 이번 작업에서 기준선을 변경하지 않았다.
