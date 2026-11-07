# REPORT: PGR7-FILE 2차 수정

PLAN.md의 attempt: 2 / bundle_fix 1~6을 기존 산출물에 이어 반영했다.
모든 시험은 포그라운드 `vitest run`으로 실행했다. 전체 하네스·커밋·push·배포·npm install은 실행하지 않았다.
마이그레이션은 bundle_fix 6과 owns에 명시적으로 허용된 `0023_files.sql`만 추가했다.

## 파일 목록과 소유권

총 23개 산출물: 이번 신규 8개, 수정 12개, 이전 산출물 유지 3개. 전부 PLAN의 owns 안이다.

- 수정: `src/server/files/completeService.ts`
- 유지: `src/server/files/fileService.ts`
- 수정: `src/server/files/intentService.ts`
- 수정: `src/server/files/types.ts`
- 신규: `src/server/files/uploadService.ts`
- 수정: `src/server/files/validator.ts`
- 수정: `src/app/api/v2/files/upload/[token]/route.ts`
- 수정: `src/app/api/v2/files/upload-intent/route.ts`
- 수정: `src/app/api/v2/files/[id]/complete/route.ts`
- 수정: `src/app/api/v2/files/[id]/download/route.ts`
- 유지: `src/server/storage/presign.ts`
- 유지: `src/server/storage/__tests__/presign.test.ts`
- 신규: `tests/pg/pgr7_files_access.test.ts`
- 수정: `tests/pg/pgr7_files_edge.test.ts`
- 수정: `tests/pg/pgr7_files_flow.test.ts`
- 신규: `tests/pg/pgr7_files_metadata.test.ts`
- 신규: `tests/pg/pgr7_files_r2.test.ts`
- 신규: `tests/pg/pgr7_files_security.test.ts`
- 신규: `tests/pg/pgr7_files_upload.test.ts`
- 신규: `tests/pg/fixtures/pgr7_files_env.ts`
- 수정: `tests/pg/fixtures/pgr7_files_fixture.ts`
- 신규: `db/migrations/0023_files.sql`
- 수정: `REPORT_PGR7-FILE.md`

시작부터 존재하던 `PLAN.md` 변경, `.handoff-snapshot.json`, `_prod_batches/AGY-pgr7-file-1/`, `agy_run.log`는 손대지 않았다.
기존 storage 파일과 추적 중인 tests/pg 파일은 수정·삭제하지 않았다. 시험 변경은 이번 PGR7 미추적 산출물에 한정된다.

## 반영 내용

1. upload-intent에 `idempotencyStoreBody:false`를 적용했다. outbox에는 `{stored:false}`만 기록하며 같은 키·본문 재요청은 409 ALREADY_PROCESSED다.
2. 토큰은 `randomBytes(32).toString('base64url')`이고 DB에는 SHA-256 해시만 남긴다. 회사·사용자 식별자를 토큰에 넣지 않는다.
3. 컨텍스트가 없는 앱 역할은 해시 전용 SECURITY DEFINER 함수로 세션의 회사·지점·생성자·파일을 찾는다. PUBLIC 실행 권한은 회수하고 cobil_app에만 부여했다. 일반 세션 조회에는 기존 RLS가 적용된다.
4. PUT은 `UPDATE ... completed_at IS NULL AND expires_at > clock_timestamp() RETURNING`으로 먼저 선점한다. 저장과 본문 검증을 같은 DB 트랜잭션 안에서 처리하므로 실패하면 선점도 롤백된다. 저장소 존재 여부로 토큰 사용을 판단하지 않는다.
5. sha256·owner_type·owner_id·purpose는 필수다. 소유자는 세션 전용 열에 저장하고 크기·해시 검증 뒤 AVAILABLE 전환과 file_link 생성을 원자적으로 처리한다. 본사에서 완료해도 원래 파일의 지점을 링크에 보존한다.
6. 다운로드는 `defineRoute({readOnly:true, action:'read', resourceType:'file_object'})`를 거친다. 공통 래퍼가 항상 JSON을 반환하므로 로컬 바이너리만 바깥 어댑터에서 Response로 전송한다. R2는 공통 래퍼에서 5분 URL을 반환한다.
7. 업로드 오류는 고정된 응답 문구와 로그만 사용해 하위 예외 메시지에 섞인 토큰도 노출하지 않는다. 선언한 크기를 초과하는 본문은 읽기를 중단한다.

## 실패 재현 후 수정

- 최초 신규 회귀 시험: `Tests 10 failed | 3 passed (13)`. outbox 토큰 유출, 201 응답 재생, 식별자 포함 토큰, 필수 필드 누락·공백, 소유자 전용 열 누락을 검출했다.
- 동시 업로드는 두 저장소 조회가 모두 쓰기 전 결과를 보게 하여 경쟁을 재현했다. 수정 전 `[200,200]`, 수정 후 `[200,409]`이며 실제 put 호출과 객체는 하나다.
- 저장소가 HttpError 메시지에 토큰을 넣어 실패하면 응답으로 새던 것도 별도 실패 확인 후 고쳤다.
- 초기에 가드는 오류 메시지 95/94, params 59/58로 실패했다. 오류 문구 고정과 명시적 params await 후 통과했으며 기준선은 바꾸지 않았다.

## 시험 이름과 통과 수 (최종 실행 원문)

### PG 통합 시험

```text
RUN  v4.1.12 A:/lanes/pgr7-file

 ✓ tests/pg/pgr7_files_security.test.ts > PGR7-FILE: 토큰 은닉·재생 방지·동시 업로드 > intent 직후 outbox payload와 세션의 모든 텍스트 열에 실제 토큰 원문이 없다 44ms
 ✓ tests/pg/pgr7_files_security.test.ts > PGR7-FILE: 토큰 은닉·재생 방지·동시 업로드 > 같은 멱등 키 재요청은 토큰을 재생·재발급하지 않고 409 ALREADY_PROCESSED다 19ms
 ✓ tests/pg/pgr7_files_security.test.ts > PGR7-FILE: 토큰 은닉·재생 방지·동시 업로드 > 업로드 토큰은 회사·사용자 ID가 없는 무작위 32바이트 base64url이다 11ms
 ✓ tests/pg/pgr7_files_security.test.ts > PGR7-FILE: 토큰 은닉·재생 방지·동시 업로드 > 같은 토큰 동시 PUT은 하나만 성공하고 실제 저장소 쓰기·객체도 하나다 40ms
 ✓ tests/pg/pgr7_files_security.test.ts > PGR7-FILE: 토큰 은닉·재생 방지·동시 업로드 > 만료 토큰 PUT은 410이고 저장소 객체·선점이 없다 30ms
 ✓ tests/pg/pgr7_files_security.test.ts > PGR7-FILE: 토큰 은닉·재생 방지·동시 업로드 > 위험한 원래 파일명 ../x로 intent를 만들어도 object_key는 회사/UUID다 13ms
 ✓ tests/pg/pgr7_files_edge.test.ts > PGR7-FILE: 파일 업로드 검증 및 예외 에지 케이스 > 1. 크기·해시 불일치 완료 요청 시 409 반환 및 PENDING_UPLOAD 상태가 유지되어야 한다 66ms
 ✓ tests/pg/pgr7_files_edge.test.ts > PGR7-FILE: 파일 업로드 검증 및 예외 에지 케이스 > 2. 만료된 토큰으로 업로드 시 거부(410)되고 저장소 부수효과가 없어야 한다 20ms
 ✓ tests/pg/pgr7_files_edge.test.ts > PGR7-FILE: 파일 업로드 검증 및 예외 에지 케이스 > 3. 같은 토큰으로 두 번 업로드 시 두 번째는 409 거부되어야 한다 22ms
 ✓ tests/pg/pgr7_files_edge.test.ts > PGR7-FILE: 파일 업로드 검증 및 예외 에지 케이스 > 4. 허용되지 않은 MIME 타입 요청 시 400 에러를 반환해야 한다 4ms
 ✓ tests/pg/pgr7_files_edge.test.ts > PGR7-FILE: 파일 업로드 검증 및 예외 에지 케이스 > 5. DB session 테이블에 업로드 토큰 원문이 노출되지 않아야 한다 (해시 검증) 11ms
 ✓ tests/pg/pgr7_files_edge.test.ts > PGR7-FILE: 파일 업로드 검증 및 예외 에지 케이스 > 저장소 실제 크기가 다르면 완료 409이며 파일·링크는 그대로다 18ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > PENDING_UPLOAD 파일 다운로드는 404다 40ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > QUARANTINED 파일 다운로드는 404다 15ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > RETENTION_LOCKED 파일 다운로드는 404다 14ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > PURGE_PENDING 파일 다운로드는 404다 14ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > PURGED 파일 다운로드는 404다 15ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > 인증 누락은 401, 권한 없는 멤버의 intent·complete·download는 403이다 18ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > 다른 지점은 complete·download 404이고 본사 완료 후에도 원래 지점 링크를 보존한다 57ms
 ✓ tests/pg/pgr7_files_access.test.ts > PGR7-FILE: 권한·지점 격리·토큰 컨텍스트 > 앱 역할은 컨텍스트 없이 세션을 열람할 수 없고 정확한 해시로만 해당 컨텍스트를 찾는다 12ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 저장 실패 Error는 선점을 롤백하고 토큰을 응답·로그에 남기지 않는다 64ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 저장 실패 HttpError는 선점을 롤백하고 토큰을 응답·로그에 남기지 않는다 30ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 잘못된 본문 길이 0는 400·부수효과 0이며 같은 토큰 재시도가 가능하다 29ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 잘못된 본문 길이 1는 400·부수효과 0이며 같은 토큰 재시도가 가능하다 24ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 잘못된 본문 길이 26는 400·부수효과 0이며 같은 토큰 재시도가 가능하다 23ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 업로드 후 저장소 객체가 없어져도 사용한 토큰은 409다 22ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 알 수 없는 토큰 bad.token는 404다 0ms
 ✓ tests/pg/pgr7_files_upload.test.ts > PGR7-FILE: 업로드 선점 롤백·저장소 독립성 > 알 수 없는 토큰 AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA는 404다 1ms
 ✓ tests/pg/pgr7_files_flow.test.ts > PGR7-FILE: 파일 업로드·완료·다운로드 정상 흐름 및 격리 > 1. 업로드 → 로컬 PUT → 완료 → 다운로드 전체 흐름이 정상 동작해야 한다 69ms
 ✓ tests/pg/pgr7_files_flow.test.ts > PGR7-FILE: 파일 업로드·완료·다운로드 정상 흐름 및 격리 > 2. 타 회사 파일 다운로드 시 404를 반환해야 한다 (테넌트 격리) 32ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > sha256 누락은 400이고 DB 파일을 만들지 않는다 10ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > owner_type 누락은 400이고 DB 파일을 만들지 않는다 3ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > owner_id 누락은 400이고 DB 파일을 만들지 않는다 2ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > purpose 누락은 400이고 DB 파일을 만들지 않는다 2ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > owner_type 공백은 400이다 1ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > purpose 공백은 400이다 1ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > sha256 null은 400이다 1ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > owner_type null은 400이다 0ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > owner_id null은 400이다 1ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > purpose null은 400이다 1ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > 크기 경계값 0는 400이다 0ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > 크기 경계값 -1는 400이다 0ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > 크기 경계값 1.5는 400이다 0ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > 크기 경계값 52428801는 400이다 15ms
 ✓ tests/pg/pgr7_files_metadata.test.ts > PGR7-FILE: 필수 메타데이터·완료 시 링크 생성 > 소유자는 세션의 전용 열에 저장하고 AVAILABLE 전에는 링크를 만들지 않는다 37ms
 ✓ tests/pg/pgr7_files_r2.test.ts > PGR7-FILE: 가짜 R2 설정 서명 URL·원문 미저장 > R2 intent는 15분 PUT URL을 한 번만 반환하며 토큰·URL을 outbox에 저장하지 않는다 34ms
 ✓ tests/pg/pgr7_files_r2.test.ts > PGR7-FILE: 가짜 R2 설정 서명 URL·원문 미저장 > R2 AVAILABLE 다운로드는 5분 GET URL이고 로컬 PUT은 404다 16ms

 Test Files  7 passed (7)
      Tests  47 passed (47)
   Start at  03:45:49
   Duration  14.06s (transform 216ms, setup 0ms, import 1.91s, tests 10.71s, environment 1ms)
```

### 저장소 단위 시험

```text
RUN  v4.1.12 A:/lanes/pgr7-file

 ✓ src/server/storage/__tests__/presign.test.ts > presignUrl (AWS SigV4 Presigned URL) > AWS S3 공식 문서 예제(test.txt, GET)의 서명 및 URL과 완벽히 일치해야 한다 4ms
 ✓ src/server/storage/__tests__/presign.test.ts > presignUrl (AWS SigV4 Presigned URL) > Cloudflare R2 구조(accountId, path-style) URL 및 서명을 정상 생성해야 한다 1ms
 ✓ src/server/storage/__tests__/presign.test.ts > presignUrl (AWS SigV4 Presigned URL) > 위험한 키(경로 탐색 ../ 등)는 assertSafeObjectKey에 의해 즉시 거부되어야 한다 1ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  03:45:52
   Duration  290ms (transform 34ms, setup 0ms, import 56ms, tests 7ms, environment 0ms)
```

AWS 공개 벡터는 [공식 SigV4 쿼리 인증 예제](https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sigv4-query-string-auth.html)와 대조했다. 운영 R2 키는 사용하지 않았다.

## verify 명령별 실제 결과

| 실제 실행 명령 | exit code | 결과 |
| --- | ---: | --- |
| `npx.cmd tsc --noEmit -p .` | 0 | 출력 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader native --no-cache tests/pg/pgr7_files_ --reporter=verbose` | 0 | 7 files / 47 tests passed |
| `npx.cmd vitest run --configLoader native --no-cache src/server/storage --reporter=verbose` | 0 | 1 file / 3 tests passed |
| `npx.cmd eslint src/server/storage src/server/files src/app/api/v2/files tests/pg --max-warnings=0` | 0 | 출력 없음 |
| `node.exe scripts/harness/line-guard.mjs` | 0 | 200줄 초과 0 / 기준선 0 |
| `node.exe scripts/harness/error-leak-guard.mjs` | 0 | 94 / 기준선 94 |
| `node.exe scripts/harness/route-params-guard.mjs` | 0 | 58 / 기준선 58 |
| `$changedTests = @(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg); if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; if ($changedTests.Count -gt 0) { $changedTests; exit 1 }; Write-Output 'PASS: existing tests/pg files unchanged'` | 0 | 기존 tests/pg 수정·삭제 없음 |

Windows PowerShell에서 `npx`는 npx.ps1 실행 정책으로 exit 1이었다. 정책 변경 없이 `npx.cmd`로 실행했다.
기본 Vitest 로더는 공유 node_modules의 .vite-temp 쓰기에서 EPERM / exit 1이었다. 설정 변경 없이 `--configLoader native --no-cache`로 같은 설정·시험을 실행했다.
PLAN의 ESLint 원문 명령(`--ext .ts` 포함)은 flat config에서 지원되지 않아 exit 1이었다. 같은 디렉터리들을 검사하는 호환 명령에서 해당 옵션만 제거했고 exit 0을 확인했다.
마지막 PowerShell 조건문은 PLAN의 `test -z`와 동일하게 비교 기준 7b17d13c 이후 기존 PG 시험의 수정·삭제가 없음을 확인한다.
추가 확인: UTF-8 BOM·치환 문자 없음, 파일별 199줄 이하, 기존 storage diff 없음, `git diff --check` exit 0.

## 남은 위험·미검증 범위

- 운영 DB에는 마이그레이션을 적용하지 않았다. 운영 반영 전 0023 적용이 필요하며 시험에서는 새 임시 DB에 전체 마이그레이션을 적용해 확인했다.
- 이전 형식 토큰이나 필수 소유자 정보가 없는 미완료 세션은 새 intent가 필요하다. 기존 행 때문에 마이그레이션이 실패하지 않도록 추가 열은 nullable이며 완료 시 누락을 거부한다.
- 실제 R2 네트워크 전송은 검증하지 않았다. 로컬 전체 흐름과 가짜 R2 설정의 URL 생성·재생 차단을 검증했다.
- 객체 저장소와 PG는 별도 시스템이다. 저장 성공 직후 DB 커밋이 실패하면 미완료 객체가 남을 가능성이 있으며 DB 상태는 AVAILABLE로 통과시키지 않는다.
- 로컬 토큰은 계약대로 요청 URL에 들어간다. 프록시·플랫폼의 URL 액세스 로그 마스킹은 이번 owns 밖이라 미검증이다.
- 전체 하네스는 사용자 지시로 실행하지 않았다. 위 개별 검증의 통과만 보고한다.
