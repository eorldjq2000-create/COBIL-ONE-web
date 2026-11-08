---
intent: PGR13-OPSFIX — 코덱스 적대 검수(A:/lanes/_score/xreview_codex/XREV_CODEX.md F1·F2·F6) 반려 사항을 닫는다. 복구 리허설이 운영 DB 를 지울 수 있는 치명 결함, 부분 복원을 성공으로 보는 거짓 성공, 백업 전용 버킷·키 미분리와 대용량 덤프 메모리 적재.
risk: high
bundle: 같은 모듈(백업·복구) 반려 3건을 한 계약으로 묶음
owns:
  - scripts/backup/**
  - src/server/backup/**
  - tests/pg/backup_restore.test.ts
  - tests/pg/backup_restore_safety.test.ts
  - docs/operations/backup.md
  - .github/workflows/scheduled-jobs.yml
  - REPORT_PGR13-OPSFIX.md
owns_source: 클로드 확인(11-08 18:50) — scripts/backup/restore-drill.mjs:41~45 는 TARGET_DATABASE_URL 과 DATABASE_URL 의 문자열 동등 비교만 하고, src/server/backup/pgCommand.ts:118 근처 pg_restore 인자에 --clean --if-exists 가 있으며 :141~143 은 종료 코드 1 을 성공으로 허용. 코덱스 XREV_CODEX.md F1(치명)·F2·F6(storeHelper.ts:9, backupService.ts:71, retention.ts:57, .github/workflows/scheduled-jobs.yml:39), 7번(pgCommand.ts:88~103 덤프 전체 메모리 적재).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/backup_restore.test.ts tests/pg/backup_restore_safety.test.ts && npx vitest run src/server/backup && node scripts/harness/line-guard.mjs && node scripts/harness/client-secret-guard.mjs && git diff --quiet HEAD -- db src/server/storage src/server/outbound src/app
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라(클로드가 검수 후 커밋). BOM 없이. 기존 시험 단언 삭제·완화 금지. 새 의존성 금지. 비밀값을 코드·로그·보고서에 쓰지 마라.
먼저 읽을 것: A:/lanes/_score/xreview_codex/XREV_CODEX.md 의 F1·F2·F6 와 3절 7번, AGENTS.md §0.

## 할 일 1번 — 실패하는 시험 먼저 (`tests/pg/backup_restore_safety.test.ts`)
- 원본과 같은 서버·같은 DB 를 가리키는 다른 표기(쿼리 문자열 추가, 대소문자, localhost↔127.0.0.1, 기본 포트 생략)의 대상 URL → 리허설이 **복원을 시작하기 전에** 거부, 원본 DB 행 수 그대로.
- 대상 DB 에 테이블이 하나라도 있으면 거부(빈 DB 에만 복원) — `--clean` 이 다른 DB 를 지우는 경로 자체를 없앤다.
- pg_restore 가 종료 코드 1(부분 실패)을 내면 리허설은 **실패**로 끝나고 기록 상태도 FAILED.
- 복원 후 검증: 원본 매니페스트에 적힌 테이블별 행 수 전부와 비교(회사·사업장·지점 3개만이 아니라 전체), 하나라도 다르면 실패.

## 할 일
2. 리허설은 대상 서버에 **새 이름의 임시 DB 를 스스로 만들어** 거기에만 복원하고 끝나면 지운다(이름 접두어 고정, 그 접두어 DB 만 지울 수 있게). `--clean` 제거. 원본·대상 식별은 URL 문자열이 아니라 접속 후 `select current_database(), inet_server_addr(), inet_server_port(), system_identifier` 로 비교해 같으면 거부.
3. 백업 시 테이블별 행 수를 매니페스트에 기록(복원 검증용).
4. 백업 전용 저장 설정 강제: `BACKUP_R2_BUCKET`·백업 전용 키 환경변수가 없으면 백업이 실패(일반 파일 버킷으로 떨어지지 않게). 문서에 버킷·키 분리, 키 권한(백업 버킷 읽기·쓰기만) 명시.
5. 덤프를 메모리에 통째로 올리지 말고 스트림(pg_dump stdout → 암호화 → 업로드, 복원은 역순)으로. 큰 DB 가정 시 메모리 상한을 REPORT 에 근거와 함께.
6. 예약 실행: `.github/workflows/scheduled-jobs.yml` 의 백업 일정이 실제로 1시간마다인지, 보존 정리 일정이 있는지 확인·보정. 실행 실패 시 알림 경로를 문서에.
7. verify 포그라운드(Postgres 기동 확인 후). REPORT: 실패 먼저, 고친 것, 시험 결과 원문 숫자.
