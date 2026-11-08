# PGR13-OPSFIX 실행 기록

계약: `PLAN.md`. 커밋·push·배포·하위 에이전트 없이 진행. 시험은 포그라운드로 실행한다.
시작 시 기존 비추적 파일 `.handoff-snapshot.json`이 있었으며 수정하지 않는다.

## 실패 시험 먼저

제품 코드 수정 전 다음 명령을 포그라운드로 실행했다.

```text
npx.cmd vitest run --configLoader native --no-cache -c vitest.pg.config.mts tests/pg/backup_restore_safety.test.ts
Test Files  1 failed (1)
Tests       11 failed (11)
Duration    2.57s
exit 1
```

같은 원본 DB의 URL 변형 6종, 기존 대상 테이블, 종료 코드 1, 실패 감사 기록,
전체 테이블 매니페스트 부재, 비핵심 원장 행 수 불일치가 실제 실패했다.
위험한 입력 시험에서는 복원 함수를 감시/대체해 원본 데이터에 복원 명령을 보내지 않았다.
최종 시험은 원본 행 보존·복원 미호출·실제 종료 코드 1·실제 임시 DB 복원/삭제까지 단언한다.

## 실행 환경

Postgres `18.6 (Ubuntu 18.6-0ubuntu0.26.04.1)` 접속 확인.
WSL 명령 실행은 `E_ACCESSDENIED`. 시험용 Windows Postgres CLI는 임시 디렉터리에만 준비한다.
프로젝트 패키지·의존성은 변경하지 않았다. 공식 [EDB](https://www.enterprisedb.com/download-postgresql-binaries) Windows Postgres 18.6 CLI를 임시 디렉터리에만 준비했다.
PowerShell 실행 정책 때문에 `npm`/`npx`는 `.cmd`로 호출했다.
연결된 읽기 전용 node_modules의 `.vite-temp` 쓰기는 EPERM이었다.
임시 npx 래퍼가 Vitest에 `--configLoader native --no-cache`만 추가한다.
시험·게이트·단언·기준선은 이 우회를 위해 변경하지 않았다.

## 계약 구현

1. 실제 원본·대상 DB/클러스터 식별자로 비교한다. IPv4/IPv6 별칭은 클러스터 식별자로 묶는다.
   URI의 쿼리 접속 대상 덮어쓰기·중복 옵션은 거부하고, 연결 기본값도 PG 명령과 동일하게 정규화한다.
2. 대상에 사용자 테이블이 있으면 거부한다. 새 `cobil_restore_drill_<32 hex>` DB만 생성·복원·삭제한다.
   `--clean`/`--if-exists`를 없애고 모든 비정상 종료를 실패로 처리한다.
3. 동일 REPEATABLE READ 스냅샷의 전체 테이블 행 수와 덤프를 묶었다.
   0행·누락·추가·비핵심 테이블을 모두 비교하며, 조회 오류를 0행으로 대체하지 않는다.
4. 부분 복원·검증 실패·정리 실패는 FAILED다. CLI도 exit 1이다.
   기록은 백업 저장소와 원본 DB에 남아 임시 DB 삭제 후에도 유지된다.
5. 전용 BACKUP_R2_BUCKET/계정/키를 필수로 하고 일반 파일 저장소로 대체하지 않는다.
   초 단위 KST 시각+실행 UUID로 동시 백업 덮어쓰기를 막는다.
6. pg_dump stdout → 스트림 GCM 암호화 → 크기/해시 집계 → 순차 multipart 업로드다.
   복원은 암호문만 임시 파일에 저장하고 전체 인증 태그를 확인한 다음 스트리밍 복호화한다.
   평문 임시 파일·덤프 전체 메모리 적재·PG stderr 원문/체크섬 값 로그를 없앴다.
7. 실제 scheduled-jobs.yml에 시간당 백업과 매일 30일 초과 보존 정리를 연결했다.
   정리 전용 키·페이지 목록 순회·실패 종료·실패 알림 경로를 문서화했다.

기존 E2E의 회사 이름/평문 표식/성공 감사 단언은 유지했다.
복원된 회사 데이터는 실제 임시 DB가 삭제되기 전에 읽고 검증한다.
감사는 삭제 후에도 남는 원본 DB에서 검증한다.

## 메모리 상한과 측정

50 GiB 압축 덤프, 테이블 수가 현재 검증 스키마와 같은 경우를 가정했다.
데이터 경로는 64 KiB 청크, R2는 8 MiB 파트 1개를 순차 처리한다.
명시적으로 살아 있는 주요 버퍼는 파트 8 MiB+송신 복사 8 MiB+단계별 청크다.
메타데이터 응답은 4 MiB로 제한하고 multipart는 최대 10,000파트에서 실패한다.
HTTP/Node/GC/pg_dump 자체 메모리는 이 버퍼 계산에 포함하지 않는다.
전체 실행의 설정상 상한은 workflow 컨테이너의 **2 GiB, 추가 swap 없음**이다.
이 제한의 원격 실행 효과는 미확인이다. 일반 CLI 실행에는 컨테이너 제한이 자동 적용되지 않는다.

합성 데이터를 로컬 저장소에 암호화→스트리밍 복호화한 원문 숫자:

```text
node scripts/backup/measure-stream.mjs 512
{"sizeMiB":512,"restoredBytes":536870912,"baselineRss":89083904,"peakRss":156729344,"rssIncrease":67645440,"maxChunkBytes":65536}
exit 0

node scripts/backup/measure-stream.mjs 2048
{"sizeMiB":2048,"restoredBytes":2147483648,"baselineRss":89337856,"peakRss":160149504,"rssIncrease":70811648,"maxChunkBytes":65536}
exit 0
```

데이터 4배에서 최대 청크는 64 KiB로 동일했다. RSS 증가는 64.51/67.53 MiB였다.
이는 합성 512 MiB/2 GiB 로컬 암복호화 측정이다. 실제 50 GiB DB·원격 R2 부하 실측은 아니다.

## 계약 검증 결과

계약 명령을 동일 순서로, 위 CLI 환경에서 실행했다. 아래 실행 전체 exit 0.

```text
npx.cmd tsc --noEmit -p .
exit 0
npx.cmd vitest run -c vitest.pg.config.mts tests/pg/backup_restore.test.ts tests/pg/backup_restore_safety.test.ts
Test Files  2 passed (2)
Tests       16 passed (16)
Duration    16.15s
exit 0
npx.cmd vitest run src/server/backup
Test Files  4 passed (4)
Tests       25 passed (25)
Duration    833ms
exit 0
node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
exit 0
node scripts/harness/client-secret-guard.mjs
[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과
exit 0
git diff --quiet HEAD -- db src/server/storage src/server/outbound src/app
exit 0
```

추가 검사: 변경 백업 범위 ESLint exit 0, git diff --check exit 0.
YAML 파싱으로 백업 `0 * * * *`, 정리 `15 18 * * *`, 실제 CLI 명령과 컨테이너 제한을 확인했다.

## 변경 파일 (`owns` 안)

```text
.github/workflows/scheduled-jobs.yml
docs/operations/backup.md
scripts/backup/restore-drill.mjs
scripts/backup/run-backup.mjs
scripts/backup/runtime.mjs
scripts/backup/prune-backups.mjs
scripts/backup/measure-stream.mjs
scripts/backup/fixtures/exit-one.mjs
scripts/backup/fixtures/failed-service.mjs
src/server/backup/auditLog.ts
src/server/backup/backupService.ts
src/server/backup/backupStore.ts
src/server/backup/crypto.ts
src/server/backup/cryptoStream.ts
src/server/backup/databaseSafety.ts
src/server/backup/localBackupStore.ts
src/server/backup/manifest.ts
src/server/backup/pgCommand.ts
src/server/backup/pgConnection.ts
src/server/backup/r2BackupStore.ts
src/server/backup/restoreService.ts
src/server/backup/retention.ts
src/server/backup/storeHelper.ts
src/server/backup/types.ts
src/server/backup/cli.unit.test.ts
src/server/backup/r2BackupStore.unit.test.ts
src/server/backup/stream.unit.test.ts
tests/pg/backup_restore.test.ts
tests/pg/backup_restore_safety.test.ts
REPORT_PGR13-OPSFIX.md
```

30개 파일의 BOM 0개를 확인했다. prebuild가 생성 파일의 줄바꿈만 바꾼 것은 원래 CRLF로 되돌렸다.
`src/data/landing/slotManifest.generated.ts`의 내용은 HEAD와 동일하며 작업 변경에 포함하지 않는다.

## 보안 검토 (백업 범위)

`security-review` 적용: 비밀값 환경변수 강제·오류/로그 최소화·매니페스트 Zod 검증·SQL 식별자 인용·
생성 DB 이름 제한·암호화 후 공용 송신·리다이렉트 거부·메타데이터/전송 크기 제한을 확인했다.
관련 실제 PG 거부/변조 시험, 송신 목 시험, secret/client-secret/error-leak 게이트를 구별해 기록했다.
새 웹 인증·쿠키·결제·화면은 없어 해당 검토는 N/A다. 원격 권한과 기존 전체 보안 감사는 미확인이다.

## 전체 하네스와 후속 검증

`NODE_OPTIONS=--max-old-space-size=8192 npm.cmd run harness`를 포그라운드로 실행했다(exit 1).
AGENTS.md의 19개라는 설명과 달리 현재 `scripts/harness.mjs`의 gates는 20개다.
```text
15/20 통과 (1 건너뜀) (4 실패) — FAIL (총 소요시간: 1196.0s)
coverage: Test Files 1 failed | 1988 passed | 1 skipped (1990)
          Tests 1 failed | 12193 passed | 1 skipped (12195)
pg:       Test Files 1 failed | 207 passed (208)
          Tests 1066 passed | 5 skipped (1071)
```
실패/건너뜀의 직접 근거:
- lint: owns 밖 6개 파일의 기존 명명 경고 21개(0 errors, 21 warnings), 최대 경고 0 초과.
  src/app/api/apply/route.success.test.ts:69, src/hooks/useEquipments.ts:43, src/lib/demo/demoCompanyPurge.ts:29,
  tests/pg/aal2_sensitive.test.ts:61, tests/pg/branch_scope_pen.test.ts:163, tests/rules/impersonation.rules.test.ts:42.
- build: Turbopack이 작업 루트 밖 node_modules 정션의 next/package.json을 찾지 못함.
- pg: owns 밖 tests/pg/list_query_plan.test.ts:37의 beforeAll 60,000ms 초과(5개 skipped).
- api-smoke: 대상 http://localhost:3000 미응답으로 SKIP. 우회 허용은 설정하지 않았다.
- coverage: 새 1 MiB 스트림 시험의 대형 Buffer deep-equality가 30,000ms 초과.
  실제 암복호화는 7/58ms였다. 1 MiB·4,081개 조각·전체 바이트 동일성 단언을 유지하고
  네이티브 Buffer.equals로 비교해 계약 검증을 다시 통과했다. 제한 시간은 바꾸지 않았다.
  전체 coverage 게이트를 별도로 재실행하여 **exit 0**을 확인했다.
```text
npx.cmd vitest run --coverage
Test Files  1989 passed | 1 skipped (1990)
Tests       12194 passed | 1 skipped (12195)
Duration    497.60s
All files   statements 54.41%, branches 51.21%, functions 39.03%, lines 56.1%
exit 0
```
목록 PG 단독 재검증: `npx.cmd vitest run -c vitest.pg.config.mts tests/pg/list_query_plan.test.ts`.
`Test Files 1 passed (1)`, `Tests 5 passed (5)`, `Duration 45.46s`, exit 0.
남은 `cobil_restore_drill_<32 hex>` 임시 DB는 최종 조회에서 0개였다.
모든 게이트 통과 조건은 충족하지 못했다. 전체 완료를 선언하지 않는다.

## 검증 한계

원격 R2 자격 증명·버킷 잠금·실제 GitHub 예약 실행·실패 알림 수신은 미확인이다.
코드와 운영 문서를 준비했으며 커밋·push·배포·외부 메시지 발송은 하지 않았다.
