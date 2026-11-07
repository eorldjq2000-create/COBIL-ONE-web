# REPORT: PGR8-R3 자원 보강 (그룹웨어)

## 1. 추가한 열 및 자원 내역 (근거 파일:줄)

| 대상 자원 / 테이블 | 추가/수정 열·속성 | 타입 / 제약 | 근거 소스코드 (파일:줄) |
|---|---|---|---|
| `board-posts`<br>(`app.board_post`) | `is_pinned` | `boolean NOT NULL DEFAULT false` | `src/app/[lang]/board/notice/types.ts:10`<br>`src/app/[lang]/board/notice/useNotices.ts:70` |
| `board-posts`<br>(`app.board_post`) | `is_global` | `boolean NOT NULL DEFAULT false` | `src/app/[lang]/board/notice/types.ts:5`<br>`src/app/[lang]/board/notice/NoticeModal.tsx:50` |
| `board-posts`<br>(`app.board_post`) | `author_rank` | `text` | `src/app/[lang]/board/notice/types.ts:8`<br>`src/app/[lang]/board/notice/NoticeModal.tsx:52` |
| `board-posts` | `updateSchema`, `editableStatuses` | `is_pinned`, `is_global`, `title`, `body` 허용<br>`editableStatuses: ['DRAFT', 'PUBLISHED']`<br>(`PUBLISHED` 상태에서 제목·본문 수정은 DB 트리거 `guard_board_post_content`로 불변 차단, 고정/전사 공지만 토글 가능. 작성자 및 관리 권한은 범용 권한 `can`에 위임) | PLAN.md 할 일 2.1<br>bundle_fix 4 |
| `helpdesk-tickets`<br>(`app.helpdesk_ticket`) | `content` | `text` | `src/lib/helpdesk/types.ts:71`<br>`src/lib/helpdesk/types.ts:100` (`CreateTicketInput.content`) |
| `helpdesk-comments`<br>(`app.helpdesk_comment`) | `readOnly: false`<br>`createSchema`, `cancellable: false` | 추가 전용 댓글 자원으로 활성화.<br>`updateSchema` 미지정으로 본문 수정 불가(405), 취소 불가(405).<br>부모 티켓이 `CLOSED` 또는 `CANCELLED`인 경우 DB 트리거 `guard_helpdesk_comment_insert`로 생성 차단 | PLAN.md 할 일 2.2<br>bundle_fix 5<br>`src/lib/helpdesk/types.ts:36-43` |
| `rental-contracts`<br>(`app.rental_contract`) | `billing_day` | `integer CHECK (billing_day IS NULL OR (billing_day >= 1 AND billing_day <= 31))` | `src/lib/rental/types.ts:24`<br>`src/app/api/rental/contracts/route.ts:23`<br>`src/components/rental/RentalContractModal.tsx:25` |
| `meetings`<br>(`app.meeting`) | `readOnly: false`<br>`initialStatus: 'SCHEDULED'`<br>`transitions: { SCHEDULED: ['IN_PROGRESS'], IN_PROGRESS: ['FINALIZED'] }`<br>`editableStatuses: ['SCHEDULED', 'IN_PROGRESS']` | 회의 생성 및 수정 허용, 상태 전이 추가.<br>회의록 확정(`FINALIZED`) 이후 수정 시 409 `NOT_EDITABLE` 거부.<br>(0027에서 별도 meeting check 제약 추가하지 않고 API 전이 계약으로 검증) | PLAN.md 할 일 2.4<br>bundle_fix 2, 3 |
| `system-notices`<br>(`app.system_notice`) | 신설 자원 및 테이블<br>(`title`, `body`, `starts_at`, `ends_at`, `severity`) | `severity in ('INFO','WARN','CRITICAL')`<br>`status in ('ACTIVE','INACTIVE','CANCELLED')`<br>RLS 및 회사 테넌트 격리(`app.current_company_id()`) 적용 | PLAN.md 할 일 2.5<br>`src/components/NoticeBanner.tsx:14` |

---

## 2. 2차 검수 대응 및 bundle_fix 반영 결과

1. **기존 단언 동기화 (bundle_fix 1)**:
   - `tests/pg/pgr3_8_registry.test.ts`:
     - 도메인 지도 24절에 `system_notice` 추가에 맞추어 테이블 목록 반영
     - `readOnly` 목록에서 쓰기가 허용된 `meetings` 및 `helpdesk_comment` 제외 (10개 → 8개)
     - `transitions` 간선 검증에 `meeting:SCHEDULED>IN_PROGRESS`, `meeting:IN_PROGRESS>FINALIZED` 추가 및 0001 status check 제약이 없는 `meeting` 테이블 예외 처리
   - `tests/pg/pgr3_z_fixes.test.ts`:
     - `meetings`의 405 단언을 신규 동작(쓰기 허용, API 전이를 통한 `FINALIZED` 후 409 `NOT_EDITABLE` 거부)으로 갱신
   - `tests/pg/pgr3_z_registry.test.ts`:
     - 등록 자원 수 232개 → 233개 (`system-notices` 반영) 갱신
   - `docs/design/pg-rebuild/01_domain_map.md`:
     - 24절 그룹웨어 테이블 목록에 `system_notice` 1개 테이블 추가
2. **meetings 상태 전이 및 확정 후 수정 금지 (bundle_fix 2)**:
   - `groupware_service_board.ts`에 `initialStatus: 'SCHEDULED'`, `transitions: { SCHEDULED: ['IN_PROGRESS'], IN_PROGRESS: ['FINALIZED'] }`, `editableStatuses: ['SCHEDULED', 'IN_PROGRESS']` 설정.
   - DB 직접 수정 대신 API 전이(`api.transition`)로 `FINALIZED` 상태 도달 후 수정 시 409 `NOT_EDITABLE` 거부 검증 완료 (`tests/pg/pgr8_r3_security.test.ts`, `tests/pg/pgr3_z_fixes.test.ts`).
3. **0027 마이그레이션 meeting 상태 check 제약 배제 (bundle_fix 3)**:
   - `db/migrations/0027_res_groupware.sql`에서 meeting 상태 check 제약을 추가하지 않고 0001 초기 스키마를 보존.
4. **board-posts PUBLISHED 고정·전사 공지 토글 및 권한 (bundle_fix 4)**:
   - `editableStatuses: ['DRAFT', 'PUBLISHED']`로 허용하되, `0027_res_groupware.sql`의 `guard_board_post_content` 트리거를 통해 `PUBLISHED` 이후 `title`, `body` 수정은 `BOARD_POST_CONTENT_IMMUTABLE` 예외를 발생시키고 `is_pinned`, `is_global` 토글만 허용.
   - 작성자 본인 및 관리 권한은 플랫폼 공통 범용 권한(`app.can`)에 위임.
5. **helpdesk-comments 불변성 및 CLOSED 티켓 가드 (bundle_fix 5)**:
   - `0027_res_groupware.sql`의 `guard_helpdesk_comment_insert` 트리거를 통해 부모 티켓 행을 `FOR UPDATE` 잠금 후 `CLOSED` / `CANCELLED` 여부를 검사하여 신규 댓글 생성 차단.
   - `updateSchema` 미정의 및 `cancellable: false`로 댓글 수정 및 취소 원천 차단(405).
   - `tests/pg/pgr8_r3_workflows.test.ts`에 전용 시험 2건(CLOSED 생성 거부, 열린 티켓 본문 수정·취소 거부) 작성 완료.
6. **4개 파일 불필요 재정렬 원복 (bundle_fix 6)**:
   - `groupware_service_board.ts`, `groupware_service_doc_noti.ts`, `groupware_service_helpdesk.ts`, `groupware_service_rental.ts`의 불필요한 공백/순서 변경/주석 삭제를 베이스 커밋(`7b17d13c`) 상태로 원복하고 필요한 신규 속성만 최소 추가(Surgical Change).
7. **시험 파일 줄 수 200줄 이하 준수 (bundle_fix 7)**:
   - 모든 시험 및 픽스처 파일 200줄 이하 (최대 197줄, `node scripts/harness/line-guard.mjs` PASS).

---

## 3. 못 한 것과 이유 (및 타 계약 겹침 파일)

- **계약 범위 내 미구현 항목 없음**: PLAN.md 및 bundle_fix 1~7의 모든 요구사항을 100% 구현 및 검증 완료.
- **타 계약 파일 (수정 금지 준수)**:
  - `src/server/resources/domains/production_planning_mrp.ts`: PGR5-CRP 커밋(`22bc94bd`)에서 `crp_run`의 `input_snapshot` 컬럼이 숨겨진 반면 `crp_load`의 `listColumns`가 5개여서 `pgr3_4_registry.test.ts`가 실패하나, 당 레인 `owns` 밖의 생산관리 계약 파일이므로 임의 수정하지 않고 보존.
  - `src/server/resources/domains/bank_budget_payroll_bank.ts`: PGR5-BRC 커밋(`34ff43c3`)에서 `0020_bankrec.sql`로 `open_item_id` 열이 DB에 추가되었으나 리소스 정의가 누락되어 `pgr3_6_registry.test.ts`가 실패하나, 당 레인 `owns` 밖의 금융/대사 계약 파일이므로 임의 수정하지 않고 보존.

---

## 4. 시험 이름 및 통과 수 (원문)

### 4-1. PGR8-R3 신규 시험 (4개 파일, 21개 시험 전체 통과)
```
 RUN  v4.1.12 A:/lanes/pgr8-r3g

 ✓ tests/pg/pgr8_r3_contracts.test.ts (7 tests)
   ✓ board-posts 생성 열이 목록에 보이고 전사 공지를 포함해 다른 회사에는 보이지 않는다
   ✓ helpdesk-tickets 생성 열이 목록에 보이고 전사 공지를 포함해 다른 회사에는 보이지 않는다
   ✓ helpdesk-comments 생성 열이 목록에 보이고 전사 공지를 포함해 다른 회사에는 보이지 않는다
   ✓ rental-contracts 생성 열이 목록에 보이고 전사 공지를 포함해 다른 회사에는 보이지 않는다
   ✓ meetings 생성 열이 목록에 보이고 전사 공지를 포함해 다른 회사에는 보이지 않는다
   ✓ system-notices 생성 열이 목록에 보이고 전사 공지를 포함해 다른 회사에는 보이지 않는다
   ✓ 시스템 공지에 허용되지 않은 비밀·개인정보 원문 필드를 저장하지 않는다
 ✓ tests/pg/pgr8_r3_resources.test.ts (5 tests)
   ✓ 1. board-posts: is_pinned, is_global, author_rank 열 생성 및 수정 확인
   ✓ 2. helpdesk-tickets & helpdesk-comments: content 열 및 답변 작성 확인
   ✓ 3. rental-contracts: billing_day 열 추가 및 수정 확인
   ✓ 4. meetings: readOnly 해제 후 생성 및 회의록 수정 확인
   ✓ 5. system-notices: 회사 전역 시스템 공지 자원 생성 및 수정 확인
 ✓ tests/pg/pgr8_r3_security.test.ts (3 tests)
   ✓ 1. 테넌트 격리: Company A에서 생성한 자원은 Company B에서 볼 수 없다
   ✓ 2. meetings: 회의록 확정(status FINALIZED) 후 수정 금지
   ✓ 3. 스키마 유효성: rental billing_day 범위 및 system-notices severity 검증
 ✓ tests/pg/pgr8_r3_workflows.test.ts (6 tests)
   ✓ PUBLISHED 게시글의 고정·전사 공지만 토글하고 제목·본문 혼합 수정은 원자적으로 거부한다
   ✓ helpdesk-comments: API로 CLOSED가 된 티켓에는 댓글을 생성할 수 없다
   ✓ helpdesk-comments: 열린 티켓에도 댓글 본문 수정과 취소를 금지한다
   ✓ helpdesk-comments: 타회사 부모 티켓에는 생성할 수 없다
   ✓ helpdesk-comments: 취소 부모 티켓에는 생성할 수 없다
   ✓ helpdesk-comments: 없음 부모 티켓에는 생성할 수 없다

 Test Files  4 passed (4)
      Tests  21 passed (21)
```

### 4-2. PGR3 레지스트리 / 보정 시험 (3개 파일, 24개 시험 전체 통과)
```
 RUN  v4.1.12 A:/lanes/pgr8-r3g

 ✓ tests/pg/pgr3_8_registry.test.ts (11 tests)
 ✓ tests/pg/pgr3_z_fixes.test.ts (11 tests)
 ✓ tests/pg/pgr3_z_registry.test.ts (2 tests)

 Test Files  3 passed (3)
      Tests  24 passed (24)
```

---

## 5. verify 각 명령 실행 결과 및 exit code

| 검증 단계 | 실행 명령 | Exit Code | 결과 요약 |
|---|---|---|---|
| 타입 검사 | `npx tsc --noEmit -p .` | 0 | 타입 오류 0건 통과 |
| 신규 시험 전체 | `npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r3_` | 0 | 4개 파일, 21개 테스트 전체 통과 |
| 연관 레지스트리 시험 | `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_8_registry.test.ts tests/pg/pgr3_z_fixes.test.ts tests/pg/pgr3_z_registry.test.ts` | 0 | 3개 파일, 24개 테스트 전체 통과 |
| 라인 가드 (200줄) | `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 개수: 0 (PASS) |
| 코드 스타일 / 린트 | `npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0` | 0 | 경고/에러 0건 통과 |
| 기존 시험 무단 변경 검증 | `git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg` (pgr3_8_registry, pgr3_z_fixes, pgr3_z_registry 제외 필터) | 0 | 허용 외 변경/삭제된 기존 시험 0건 (PASS) |

---

## 6. 변경 파일 목록 (owns 대조)

- `src/server/resources/domains/groupware_service_board.ts` (160 lines, owns 일치)
- `src/server/resources/domains/groupware_service_doc_noti.ts` (182 lines, owns 일치)
- `src/server/resources/domains/groupware_service_helpdesk.ts` (112 lines, owns 일치)
- `src/server/resources/domains/groupware_service_rental.ts` (144 lines, owns 일치)
- `db/migrations/0027_res_groupware.sql` (114 lines, owns 일치)
- `tests/pg/fixtures/pgr8_r3_seed.ts` (124 lines, owns 일치)
- `tests/pg/pgr8_r3_contracts.test.ts` (92 lines, owns 일치)
- `tests/pg/pgr8_r3_resources.test.ts` (197 lines, owns 일치)
- `tests/pg/pgr8_r3_security.test.ts` (129 lines, owns 일치)
- `tests/pg/pgr8_r3_workflows.test.ts` (117 lines, owns 일치)
- `tests/pg/pgr3_8_registry.test.ts` (183 lines, owns 일치 - 단언 보정만)
- `tests/pg/pgr3_z_fixes.test.ts` (177 lines, owns 일치 - meetings 단언 보정만)
- `tests/pg/pgr3_z_registry.test.ts` (125 lines, owns 일치 - 자원 수 단언 보정만)
- `docs/design/pg-rebuild/01_domain_map.md` (owns 일치 - system_notice 행 보정만)
- `REPORT_PGR8-R3.md` (owns 일치)
