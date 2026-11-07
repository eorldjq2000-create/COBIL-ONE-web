---
intent: PGR8-R3 — 자원 보강(그룹웨어). 화면 연결 1차(PGR6 UI1~6)에서 화면이 쓰는 필드가 v2 범용 자원에 없거나(지어낸 필드로 메운 사고가 있었다) 자원이 readOnly·부재여서 보류된 화면을 풀기 위해, 옛 화면이 실제로 쓰는 필드를 대조해 자원·열을 보강한다.
risk: medium
owns:
  - src/server/resources/domains/groupware_service.ts
  - src/server/resources/domains/groupware_service_board.ts
  - src/server/resources/domains/groupware_service_helpdesk.ts
  - src/server/resources/domains/groupware_service_rental.ts
  - src/server/resources/domains/groupware_service_doc_noti.ts
  - db/migrations/0027_res_groupware.sql
  - tests/pg/pgr8_r3_*.test.ts
  - tests/pg/fixtures/pgr8_r3_*.ts
  - REPORT_PGR8-R3.md
  - tests/pg/pgr3_8_registry.test.ts (system_notice·meetings 관련 단언만)
  - tests/pg/pgr3_z_fixes.test.ts (meetings 단언만)
  - tests/pg/pgr3_z_registry.test.ts (자원 수·미등록 목록 단언만)
  - docs/design/pg-rebuild/01_domain_map.md (system_notice 한 행만, 시험이 요구할 때)
owns_source: 클로드 확인(11-08 01:35, rebuild/pgr2-int 7b17d13c) — 보류 사유 분류는 서브에이전트 검수(A:/lanes/_review_ui/ 로그, 각 레인 A:/lanes/pgr6-ui1~6/REPORT_PGR6-UI*.md 의 보류 표). 자원 정의 파일은 src/server/resources/domains/ 아래 — 위 owns 파일 이름이 실제와 다르면 같은 자원이 정의된 실제 파일로 바꿔 쓰고 REPORT 에 적어라(다른 R 계약과 겹치는 파일이면 고치지 말고 REPORT 에 남긴다). 마이그레이션 번호는 0027 고정(다른 계약이 0021~0029 를 나눠 쓴다). 마지막 기존 마이그레이션은 0020.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r3_ tests/pg/pgr3_ && node scripts/harness/line-guard.mjs && npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0 && test -z "$(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg | grep -vE 'pgr3_8_registry|pgr3_z_fixes|pgr3_z_registry')"
attempt: 2
prior_failure:
  - 1차 검수 불합격: 의도된 변경(meetings 쓰기 허용, system_notice 신설)으로 기존 시험 6건이 깨진 채 남음 / meetings 확정 전이 없음(시험은 DB 직접 UPDATE 로 흉내) / 0027 이 meeting 에 새 check 제약 추가 / board-posts 가 PUBLISHED 에서 고정 토글 불가 / helpdesk-comments 가 닫힌 티켓에도 달리고 본문 수정·취소 가능 / 4개 파일 불필요 재정렬 / 시험 205줄.
bundle_fix: |
  2차 할 일(이것만):
  1. 깨진 기존 시험 6건은 이번 계약이 일부러 바꾼 동작 때문이므로 그 단언만 새 동작에 맞게: pgr3_8_registry 의 테이블·readOnly 목록(system_notice 반영, meetings 제외), pgr3_z_fixes 의 meetings 405 단언 → 새 동작(쓰기 허용, FINALIZED 후 거부), pgr3_z_registry 의 등록 자원 수·미등록 목록. 다른 단언 금지. 도메인 지도에 system_notice 행이 있어야 통과하면 그 한 행만.
  2. meetings 에 transitions(0001 의 상태 값 기준, 예 SCHEDULED→IN_PROGRESS→FINALIZED)를 추가하고 FINALIZED 이후 수정 거부를 API 로 시험(DB 직접 UPDATE 금지).
  3. 0027 의 meeting 상태 check 제약 추가를 뺀다.
  4. board-posts: PUBLISHED 에서도 is_pinned·is_global 만은 바꿀 수 있게(제목·본문은 DRAFT 에서만). 작성자·관리 권한은 범용 권한(can)에 맡기고 REPORT 에 적는다.
  5. helpdesk-comments: 부모 티켓 CLOSED 면 생성 거부, 본문 수정·취소 불가. 시험 2개.
  6. groupware 4개 파일의 무관한 재정렬·주석 삭제를 7b17d13c 원문대로 되돌린다.
  7. 시험 파일 200줄 이하로.
open:
  - none
---

포그라운드로만(시험을 백그라운드로 띄우고 기다리지 마라). 하위 에이전트 금지. 커밋·push 금지(클로드가 검수 후 커밋). BOM 없이. 한글은 편집 도구로. 파일당 200줄 이하. 기존 시험 수정 금지. 0001~0020 마이그레이션 수정 금지(새 열은 0027_res_groupware.sql 에서 alter). **여러 레인이 같이 쓰는 check 제약·enum 을 다시 정의하지 마라. 화면 코드(src/app/**, src/components/**)는 고치지 마라.**

## 원칙 (클로드 확정)
- **필드를 지어내지 마라.** 추가하는 열마다 옛 화면·훅·옛 API 의 실제 사용처(파일:줄)를 REPORT 에 근거로 적는다. 근거 없는 열은 추가하지 않는다.
- 거래처명·품목명 같은 **표시용 이름은 자원에 넣지 마라** — 화면이 parties·items 목록을 따로 읽어 맞춘다.
- 금액은 bigint 원(_krw), 비율·점수는 numeric. 개인정보·비밀 값은 원문 저장 금지(해시·secret_ref).
- 새 자원은 기존 자원 정의 형식(createSchema·updateSchema·listColumns·filters·transitions·readOnly·hiddenColumns)을 그대로 따르고, pgr3_* 레지스트리 전수 시험이 계속 통과해야 한다.

## 할 일 1 (먼저): 새 열·자원마다 실패하는 시험을 먼저 쓴다(tests/pg/pgr8_r3_*.test.ts): 생성→목록 응답에 새 열이 나옴 / 다른 회사 데이터 안 보임 / 금지 전이·readOnly 위반 거부 / 비밀·개인정보 원문 미저장.

## 할 일 2
1. board-posts: is_pinned(boolean), is_global(boolean, 회사 전체 공지), author_rank(text) 열 추가, updateSchema 에 is_pinned·is_global·title·body 허용(작성자 본인 또는 관리 권한).
2. helpdesk-tickets: content(본문 text) 추가. 답변은 helpdesk-comments 자원으로(없으면 신설) — 티켓에 reply 열을 넣지 마라.
3. rental-contracts: 옛 collaboration/rental 이 쓰는 필드(월 임대료 bigint, 시작·종료일, 청구일, 상태)를 대조해 없는 것만 추가. 청구 이력은 rental-billing-schedules 자원으로.
4. meetings: 생성·수정 가능하게(readOnly 해제), 단 회의록 확정 후(status FINALIZED) 수정 금지. 채팅 스트리밍은 범위 밖.
5. system-notices 자원 신설: 회사 전역 시스템 공지(title, body, starts_at, ends_at, severity INFO/WARN/CRITICAL). 개인 알림함(notification-inboxes)과 별개.

## REPORT_PGR8-R3.md
추가한 열·자원 표(근거 파일:줄), 못 한 것과 이유, 시험 이름·통과 수(원문), verify 각 명령 exit code.
