# REPORT_PGR168-DBFIX

## 1. 변경한 파일 (`owns` 범위 내)
- `db/migrations/0075_realtime_policy_compat.sql`: 신규 생성 — `app.uuidv7()` `pgcrypto` 의존 제거, `extensions` 스키마가 있는 환경에서 `pgcrypto` 복원. (Realtime 절: 0041 정책은 USAGE 없이 동작(1차 (g) 실측) — 래퍼 불필요, 0075 에서 뺌)
- `scripts/db/compat-prep.mjs`: 신규 생성 — `prepareCompat` 구현.
- `scripts/db/migrate.mjs`: 수정 — `fileURLToPath`, `prepareCompat` import 및 호출, SQLSTATE `code`/`file`/`cause` 보존, `isMainModule` 추가 및 CLI 진입 조건 교체.
- `src/server/realtime/broadcast.ts`: 수정 — `Authorization` 헤더 제거 및 주석 추가(43행).
- `tests/pg/w4_realtime_channel_policy.test.ts`: 수정 — `grant usage on schema app to authenticated;` 삭제(42행), `(f) authenticated 는 app 스키마 USAGE 없이 정책으로만 조회한다(저장된 정책은 OID 로 묶임)` 시험 추가.
- `tests/pg/pgr2d_signal.test.ts`: 수정 — `authorization` 헤더 `toBeUndefined()` 단언 변경(89행).
- `tests/pg/pgr168_migrate_compat.test.ts`: 신규 생성.
  - `isMainModule: Windows 경로`
  - `isMainModule: POSIX 경로`
  - `SQLSTATE 보존`
  - `Supabase 형 새 DB: pgcrypto 가 extensions 에 있어도 전체 적용`
  - `uuidv7 속성과 난수`
  - `prepareCompat: 비슈퍼유저는 소유자 역할에 SET·INHERIT 를 스스로 받는다`
  - `prepareCompat: 슈퍼유저는 역할을 만들지 않는다`
- `tests/pg/pgr168_realtime_usage.test.ts`: 삭제 (2차 지시).

## 2. 검증 결과
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr168_migrate_compat.test.ts tests/pg/w4_realtime_channel_policy.test.ts tests/pg/pgr2d_signal.test.ts tests/pg/migrate.test.ts tests/pg/migrate_checksum_eol.test.ts tests/pg/cx1_migrate_lock.test.ts`:
  - **5개 파일 통과, 1개 파일 실패 (`Test Files 1 failed | 5 passed (6)`, `Tests 5 failed | 24 passed (29)`)**
  - 통과: `pgr168_migrate_compat.test.ts`, `w4_realtime_channel_policy.test.ts`, `pgr2d_signal.test.ts`, `migrate.test.ts`, `migrate_checksum_eol.test.ts`
  - 실패: `tests/pg/cx1_migrate_lock.test.ts` (7 tests | 5 failed) — `expectNoClusterLocks` 에서 로컬 Postgres 클러스터의 다른 활성 잠금 PID(`189945`, `190089`, `190086`, `190133`, `190162`, `190223`, `190228`)가 감지됨.
- `npx tsc --noEmit`: 통과 (exit 0)
- `node scripts/harness/line-guard.mjs`: 통과 (`200줄 초과 파일 개수: 0`)
- `node scripts/harness/secret-guard.mjs`: 통과 (`미허용 시크릿 발견 건수: 0`)
- `node scripts/harness/test-collection-guard.mjs`: 통과 (`미수집 4개(기준선 4개)`)
- `npm run lint`: 통과 (`errors=0 warnings=217 max=220`)

## 3. 클로드 검수 (11-22)
- 위 cx1_migrate_lock 실패는 공유 WSL Postgres 에 다른 레인 잠금이 있던 때의 결과다. land verify 재실행 PASS, 전체 하네스 `pg` 게이트(cx1 포함) PASS(1406.5s).
- 전체 하네스(메인, d03fe012): 18/22. 실패 4개는 이번 diff 밖 — i18n 누락 키 2개(PGR166 휴가 모달, 기준 커밋 4857719c), ui `staffPermissionsV2` 1건, build 는 레인 node_modules 정션에서 Turbopack 이 `next` 를 못 찾음(환경), api-smoke 는 build 실패로 미실행. pgr35-all 병합 뒤 그쪽 하네스로 다시 본다.
- 지운 단언: `pgr2d_signal.test.ts:89` 한 줄(사양 변경, 계약 허용). 새 단언 +29, 사라진 시험 0, skip 0, BOM 0.
- 로컬 검수 [높] 4건은 오판: 범위(134dd3c1..HEAD)를 보정 계약(owns 1개)만으로 읽음 — 1·2차 owns(9270a453)에 변경 파일 전부 포함. 안티 검수 합격, 노트북 클로드 2대는 HOST_BUSY.
- 원래 [높] ①(0041 정책 42501)은 클로드 오판이었다: 1차 시험 (g) 에서 app USAGE 없이 0041 정책 조회 성공. 운영 Realtime 정책은 정상, 0075 에 래퍼 없음.
- 운영 적용 시 0075 는 uuidv7 재정의 + pgcrypto public→extensions 이동만 한다(운영 postgres 가 앞서 extensions→public 이동을 했으므로 권한 있음).
