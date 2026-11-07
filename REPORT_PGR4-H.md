# PGR4-H 구현·검증 보고

상태: 구현 반영, 검증 미완료. PLAN의 verify 전체 exit 0 조건은 충족하지 못했다.
기준 커밋: `9ce1422c75323e2255d88a887f2399a13dcac388`, 브랜치: `rebuild/pgr4-h`.
하위 에이전트·패키지 설치·실제 R2 호출·커밋·push·배포·전체 하네스는 실행하지 않았다.
모든 시험은 CLI의 포그라운드 명령으로 실행했다. 파일은 UTF-8, BOM 없이 작성했다.

## 변경 파일과 함수

| 파일 | 변경 |
| --- | --- |
| `src/server/http/types.ts` | `BeforeTxContext`, `RouteDefinition.beforeTx`, `RouteContext.pre` 추가 |
| `src/server/http/defineRoute.ts` | `authorize`, `cachedResponse`, `withHookSession` 및 훅 실행 순서 |
| `src/server/storage/objectStore.ts` | `ObjectStore`, `getObjectStore`, 필수 환경 설정 검증 |
| `src/server/storage/keys.ts` | `assertSafeObjectKey`, `encodeS3Component` |
| `src/server/storage/localDisk.ts` | `LocalDiskObjectStore.put/get/delete`, 원자적 게시·중복 바이트 재사용 |
| `src/server/storage/sigv4.ts` | `signS3Request`: SHA256/HMAC, URI·헤더·쿼리 정렬 |
| `src/server/storage/r2.ts` | `R2ObjectStore.put/get/delete`, fetch·SigV4·10초 타임아웃 |
| `src/server/import/storeOriginal.ts` | `storeImportOriginal`: 대상·크기·파싱 검사 후 원본 저장 |
| `src/app/api/v2/imports/route.ts` | POST 훅, AVAILABLE 메타데이터, 중복 파일 참조 재사용 |
| `tests/pg/pgr4_h_before_tx.test.ts` | 훅 순서·권한·멱등·동시 요청·오류·권한 취소 시험 |
| `tests/pg/pgr4_h_object_store.test.ts` | 로컬 왕복·키 거부·동시 저장·설정 누락 시험 |
| `tests/pg/pgr4_h_r2.test.ts` | AWS GET/PUT 벡터, 로컬 HTTP 왕복, 타임아웃·오류 비노출 |
| `tests/pg/pgr4_h_import_storage.test.ts` | 원본 일치·AVAILABLE·중복·회사 격리·실패·격리 상태 시험 |
| `REPORT_PGR4-H.md` | 이 보고서 |

모두 owns 안이다. 기존 `PLAN.md` 변경과 `.handoff-snapshot.json`은 작업 전부터 존재했고 수정하지 않았다.
기존 추적 시험과 `db`, `src/server/auth`, `src/server/db`, `src/server/resources` 변경 없음 검사를 통과했다.

## 권한 판정 및 멱등 처리

인증 → 입력 검증 → 기존 대리접속 분기 → 훅 전 사전 트랜잭션 순서다.
사전 트랜잭션에서 기존 활성 멤버십 SQL과 동일한 `can` 판정을 실행한다.
기존 DB 컨텍스트 초기화인 `app.begin_request`도 동일하게 적용한다.
사전 트랜잭션을 COMMIT한 다음 훅을 실행하므로 저장소 I/O 중 열린 트랜잭션은 없다.
본 트랜잭션에서도 같은 권한 판정을 반복하고 기존 멱등 선점·저장 함수를 사용한다.
훅이 없는 라우트는 기존 `withRequest/withReadRequest` 경로를 사용한다.

훅이 있는 쓰기 요청은 회사 UUID와 멱등 키의 PostgreSQL 세션 advisory lock으로 직렬화한다.
사전 검사·훅·본 트랜잭션이 하나의 예약 연결을 재사용하므로 별도 연결을 기다리는 풀 고갈을 피한다.
세션은 finally에서 `release(true)`로 종료해 잠금을 해제한다.
저장된 응답·다른 본문 충돌·본문 저장 금지 표식은 훅 전에 처리한다.
동시 요청 4건에서 훅 4회 실행 실패를 재현한 뒤, 1회 실행으로 통과했다.

## 저장소와 가져오기

`OBJECT_STORE=local`이면 `OBJECT_STORE_DIR`가 필수다.
`OBJECT_STORE=r2`이면 `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`가 필수다.
누락·다른 선택 값에는 기본 저장소로 대체하지 않고 오류를 던진다.
저장소가 `bucket`을 제공한다. 로컬은 `local`, R2는 설정한 버킷 이름이다.

로컬 키의 `..`·절대경로·역슬래시·NUL과 경로 별칭·하위 심볼릭 링크 접근을 거부한다.
완성된 임시 파일을 hard link로 게시해 Windows의 같은 원본 동시 rename 충돌을 피한다.
이미 같은 바이트가 있으면 재사용하고, 다른 바이트의 덮어쓰기는 rename으로 처리한다.

R2는 region `auto`, service `s3`, node:crypto 서명을 사용하고 redirect를 거부한다.
서명 값은 [AWS 공식 예제](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html)의 GET·PUT Authorization 전체와 대조했다.
[Cloudflare 공식 API 문서](https://developers.cloudflare.com/r2/api/s3/api/)의 엔드포인트·region을 확인했다.
시험은 공개 예제 자격증명만 사용하고 fetch를 127.0.0.1 서버로 연결했다.

원본 키는 `imports/<company_id>/<sha256hex>`다. 디스크 바이트와 SHA256·크기·버킷을 검증했다.
동일 회사·버킷·키에 대한 DB 유일 제약에 맞춰 기존 AVAILABLE file_object를 재사용한다.
격리된 객체는 AVAILABLE로 승격하지 않는다. 새 import_job은 기존 파일을 참조할 수 있다.
DB가 실패해도 이미 저장된 객체를 삭제하지 않는다. 다른 요청이 같은 객체를 참조할 수 있기 때문이다.
같은 회사·해시의 재시도는 같은 키를 재사용하여 같은 원본의 고아 객체가 중복 생성되지 않는다.
서로 다른 해시의 실패 객체 정리는 이 계약 범위에 없다.

## 실행 명령 및 실제 결과

| 명령 | 결과 |
| --- | --- |
| `npx.cmd tsc --noEmit -p .` | exit 0 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader runner` | exit 1: 98파일, 410시험 중 409통과·1실패, 372.99초 |
| `node scripts/harness/line-guard.mjs` | exit 0: 200줄 초과 0 / 기준선 0 |
| `npx.cmd eslint src/server src/app/api/v2 tests/pg --max-warnings=0` | exit 1: 기존 시험 경고 3개 |
| `node scripts/harness/error-leak-guard.mjs` | exit 0: 94 / 기준선 94 |
| `node scripts/harness/route-params-guard.mjs` | exit 0: 58 / 기준선 58 |
| 기존 시험 MD 차이 없음 검사(PowerShell로 `test -z` 조건 동등 구현) | exit 0 |
| `git diff --quiet 9ce1422c -- db src/server/auth src/server/db src/server/resources` | exit 0 |
| 변경 파일만 대상인 ESLint 명령(아래) | exit 0 |
| `git diff --quiet 9ce1422c -- tests/pg/pgr2c_auth_expired.test.ts .eslintrc.json` | exit 0 |
| `git diff --check` | exit 0 |

추가 ESLint 실제 명령:
```text
npx.cmd eslint src/server/http/defineRoute.ts src/server/http/types.ts src/server/storage src/server/import/storeOriginal.ts src/app/api/v2/imports/route.ts "tests/pg/pgr4_h_*.test.ts" --max-warnings=0
```

PowerShell에서 `npx.ps1` 실행이 제한되어 `npx.cmd`를 사용했다.
공유 node_modules의 .vite-temp 쓰기가 거부되어 `--configLoader runner`를 추가했다.
전체 PG 시험에는 `OBJECT_STORE=local`, 임시 `OBJECT_STORE_DIR`를 명시했다.
기존 가져오기 시험을 수정하거나 저장소 기본값을 추가하지 않았다.

실패 먼저 확인한 기록:
- 훅 초기: 6시험 중 4실패 → 구현 후 기존 인증·대리접속 포함 25시험 통과(exit 0).
- 저장소 초기: 모듈 없음으로 2개 suite 실패 → 구현·Windows 동시 게시 수정 후 27시험 통과(exit 0).
- 가져오기 초기: 7실패 → 원본 저장·중복 참조 구현 후 7통과(exit 0).
- 동시 훅: 호출 4회 실패 → 세션 잠금 적용 후 훅·가져오기 14시험 통과(exit 0).
- R2 필수 필드 누락+추가 필드: 4실패 → 명시 필드 검증 후 저장소·R2 32시험 통과(exit 0).
- 마지막 권한 취소 시험 보강 후 전체 PG 실행: 기존 시험 전부 통과, 새 시험 1건 준비 데이터 실패.

## 미처리 및 범위 밖 발견

1. `tests/pg/pgr4_h_before_tx.test.ts:142`의 새 시험 준비 데이터가 `_record_template_check`를 위반한다.
   `cancelled_at`을 설정할 때 `cancelled_by`와 `cancel_reason`도 함께 설정해야 한다.
   직접 쓰기·원자적 교체·다른 편집 도구 모두 EPERM/액세스 거부로 아래 수정이 반영되지 못했다.
   쓰기 권한 복구를 요청했으며, 수정 후 해당 시험과 전체 PG 시험의 재실행이 남았다.

필요한 SQL 교체(새 시험 안의 cancelGrants):
```sql
UPDATE app.permission_grant
SET cancelled_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END,
    cancelled_by = CASE WHEN $3 THEN $2::uuid ELSE NULL END,
    cancel_reason = CASE WHEN $3 THEN 'PGR4-H test cancellation' ELSE NULL END
WHERE company_id = $1 AND member_id = $2
```
바인딩: `[env.seed.companyAId, env.seed.memberAId, cancel]`.

2. 기존 `tests/pg/pgr2c_auth_expired.test.ts:38,41,49`의 `userId` 경고 3개가 전체 ESLint를 실패시킨다.
   기준 커밋 대비 해당 파일·ESLint 설정의 차이가 없음을 exit 0으로 확인했다.
   기존 시험 수정 금지·owns 밖이므로 고치지 않았고 경고 임계값도 바꾸지 않았다.

## verify 실행 기록 끝 20줄

```text
exit 1
$ node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
exit 0
$ node scripts/harness/route-params-guard.mjs
[Route Params Guard] PASSED: Found 58 violations across 198 dynamic routes (within baseline 58).
exit 0
$ $taskModifiedTests = @(git diff --name-only --diff-filter=MD 9ce1422c -- tests/pg)
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($taskModifiedTests.Count -ne 0) { $taskModifiedTests; exit 1 }
Write-Output 'Existing tracked tests unchanged'
exit 0
warning: unable to access 'C:\Users\cs376/.config/git/ignore': Permission denied
Existing tracked tests unchanged
exit 0
$ git diff --quiet 9ce1422c -- db src/server/auth src/server/db src/server/resources
exit $LASTEXITCODE
warning: unable to access 'C:\Users\cs376/.config/git/ignore': Permission denied
exit 0
```

커밋 제안 메시지: `feat(pgr4-h): add authorized beforeTx hooks and persist import originals to object storage`
커밋은 실행하지 않았다. 위 미처리 검증이 남아 통과·완료를 선언하지 않는다.
