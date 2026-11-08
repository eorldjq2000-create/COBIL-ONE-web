---
intent: PGR12-OPS1 — 사장님 결정(11-08 A안) 백업 방식을 구현한다. 1시간마다 Postgres 덤프를 암호화해 Cloudflare R2(백업 전용 버킷)에 올리고, 복구 리허설 스크립트로 실제로 되돌릴 수 있는지 검증한다. PITR($100/월) 대신 월 $1 미만.
risk: medium
bundle: 백업·복구 리허설·기록을 한 계약으로 묶음
owns:
  - scripts/backup/**
  - src/server/backup/**
  - tests/pg/backup_restore.test.ts
  - docs/operations/backup.md
  - REPORT_PGR12-OPS1.md
owns_source: 클로드 확인(11-08 17:10) — 기록 테이블 app.backup_run(0001_init.sql:3373)·app.restore_drill(:3386)은 있으나 쓰는 코드 없음(git grep). R2 업로드는 src/server/storage/r2.ts(EGRESS 로 공용 송신 함수 경유). 결정 근거 금고 MY-DB_session_20261106.md "PITR 초반 끔, 일일·수동 백업", A:/lanes/_MORNING.md 11-08 14:00 A안.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/backup_restore.test.ts && npx vitest run src/server/backup && node scripts/harness/line-guard.mjs && node scripts/harness/client-secret-guard.mjs && git diff --quiet HEAD -- db src/server/storage src/server/outbound
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 시험은 포그라운드로. 커밋하지 마라. BOM 없이.
먼저 읽을 것: AGENTS.md §0(비밀값·개인정보 송신 금지), C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md 의 백업·pg_restore 관련 references.
**새 의존성 추가 금지.** 암호화는 Node 내장 crypto(AES-256-GCM). 키는 환경변수 `BACKUP_ENCRYPTION_KEY`(32바이트 base64)로만 — 코드·로그·보고서에 키 값 금지. 덤프 원문(평문)은 디스크에 남기지 마라(스트림으로 암호화하거나 끝나면 즉시 삭제, 임시 파일은 A 드라이브 아래).
R2 업로드는 기존 `src/server/storage/r2.ts` 를 그대로 쓴다(수정 금지). 시험에서는 R2 대신 로컬 폴더 대상(같은 인터페이스)으로 돈다.

## 할 일 1번 — 실패하는 시험 먼저 (`tests/pg/backup_restore.test.ts`)
- 시드 DB → 백업(덤프+암호화+로컬 대상 업로드) → 새 빈 DB 로 복구(복호화+pg_restore) → 업무 테이블 행 수·대표 행 내용이 같다.
- 암호화된 산출물에 평문 표식(시드에 넣은 고유 문자열)이 없다. 키가 틀리면 복구가 실패한다(인증 태그).
- 백업 실행 결과가 app.backup_run 에, 리허설 결과가 app.restore_drill 에 기록된다(이 테이블의 회사 범위 칸(_record_template)을 읽고, 클러스터 전체 백업을 어느 회사 행으로 기록할지 판단해 REPORT 에 근거 — 플랫폼 운영용 회사 행이 스키마에 있으면 그것, 없으면 기록 방식 제안만 하고 테이블 쓰기는 시험에서 빼지 말고 REPORT 에 "open" 으로).
- 보존: 30일 지난 백업 키 목록을 삭제 대상으로 고르는 함수가 정확(날짜 경계 시험, KST 기준).

## 할 일
2. `scripts/backup/run-backup.mjs`(1시간 예약 실행용 진입점), `scripts/backup/restore-drill.mjs`(분기 리허설), 공용 로직은 `src/server/backup/**`. pg_dump/pg_restore 는 `-Fc` 형식, 연결 문자열은 환경변수.
3. 예약 실행 방법 문서 `docs/operations/backup.md`: Cloudflare Cron Trigger 또는 외부 스케줄러 중 무료로 되는 방법, R2 버킷 2개(파일·백업) 분리, 백업 버킷 키 권한 최소(쓰기·읽기만, 삭제는 보존 정리 작업만), 키 보관 방법, 복구 절차(사람이 따라 할 수 있게).
4. verify 포그라운드. REPORT_PGR12-OPS1.md: 실패 먼저, 산출물 크기·소요 시간(시드 기준), 암호화·복구 시험 결과, open 항목.
