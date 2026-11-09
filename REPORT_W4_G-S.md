# PGR19-GS W4 확장 흐름 G-S (그룹웨어·프로젝트·렌탈) 구현 완료 보고서 (Attempt 2)

## 1. 계약 할 일 됨/안 됨 현황표

| 번호 | 계약 할 일 항목 | 상태 | 검증 근거 및 구현 상세 |
|---|---|---|---|
| **할 일 1-1** | 전자문서 버전 등록 시 동일 current_version 동시 요청 충돌(409) 방어 | **됨** | `tests/pg/w4_g_documents.test.ts`: expected_version 불일치 시 409 및 트랜잭션 내 원자적 버전 번호 증가 |
| **할 일 1-2** | 타사 파일/폴더·비권한 메시지·비참석 회의 RLS 차단 (응답/쓰기 0) | **됨** | `tests/pg/w4_g_documents.test.ts`, `tests/pg/w4_g_collaboration.test.ts`: 회사 격리 및 AAL2 토큰 기반 403/404 거부 |
| **할 일 1-3** | 렌탈 계약·청구 주기 동시 실행 중복 차단 및 보증금 잔액 초과 반환 차단 | **됨** | `tests/pg/w4_g_rental.test.ts`: 동일 일자 청구 중복 409, 보증금 잔액 20만원 초과 반환 시도 시 409 CONFLICT 차단 |
| **할 일 1-4** | 승인 공수 정정·마감 티켓 댓글/재배정 차단, 역전 기간/음수 공수 차단 | **됨** | `tests/pg/w4_g_projects.test.ts`, `tests/pg/w4_g_helpdesk.test.ts`: CLOSED 티켓 409, 음수 분 400 거부, 역전 기간 400 거부 |
| **할 일 2-1** | 공지/일정 author/organizer 로그인 신원 검증 및 기존 기능 대조 | **됨** | `src/server/groupware/w4/calendar.ts`: session member_id 기반 검증 및 권한 확인 |
| **할 일 2-2** | calendar 참석자 추가/응답, 회의 진행, 쪽지 읽음, 협업 작업 상태 전이 | **됨** | `src/app/api/v2/groupware/calendar/...`, `meetings/...`, `messages/...`, `tasks/...` 라우트 구현 및 비즈니스 로직 완성 |
| **할 일 2-3** | 메시지/문서 참여자 및 폴더 ACL, 허용 열 격리 | **됨** | `src/server/groupware/w4/documents.ts`, `messages.ts`: 권한 및 허용 프로젝션 적용 |
| **할 일 2-4** | doc-versions 추가 전용 action, file_object_id AVAILABLE/용량 검증 | **됨** | `src/app/api/v2/groupware/documents/[id]/versions/route.ts`: PENDING_UPLOAD 거부 및 AVAILABLE 검증 |
| **할 일 2-5** | 부모 current_version 증가 + 새 버전 등록 단일 트랜잭션 원자적 처리 | **됨** | `src/server/groupware/w4/documents.ts`: BEGIN...COMMIT 트랜잭션 내 처리 |
| **할 일 2-6** | 임의 JSON/필드 주입 방지 및 표준 스키마 준수 | **됨** | `src/server/groupware/w4/schemas.ts`: Zod 스키마 엄격 검증 |
| **할 일 2-7** | 프로젝트 상태 전이(ACTIVATE/CLOSE) 및 공수(timesheet) 제출/승인/정정 | **됨** | `src/server/groupware/w4/projects.ts`, `timesheets.ts`: 종료 프로젝트 추가 차단 및 승인 후 정정 허용 |
| **할 일 2-8** | readOnly 자원 범용 POST 대신 전용 action 라우트 사용 | **됨** | `src/app/api/v2/groupware/calendar/[id]/participants/route.ts` 등 전용 엔드포인트 구현 |
| **할 일 3-1** | 렌탈 자산 예약/개시/중지/반납 상태 원자 처리 및 이중 반납 차단 | **됨** | `src/server/groupware/w4/rental.ts`: 자산 상태 RENTED <-> AVAILABLE 전이 및 중복 활성화/이중반납 409 차단 |
| **할 일 3-2** | 청구 주기 및 청구 일정 생성 멱등성 보장 | **됨** | `src/server/groupware/w4/rentalBilling.ts`: 동일 주기/일자 중복 청구 시 409 거부 |
| **할 일 3-3** | rental-deposits 보증금 수납(RECEIPT) 및 반환(RETURN) 원장 기록 | **됨** | `src/app/api/v2/groupware/rental-contracts/[id]/deposit/route.ts`: 잔액 누적 집계 및 초과 반환 차단 |
| **할 일 3-4** | 외부 효과 분리 및 멱등키 보장 | **됨** | `defineRoute` 멱등키 캐싱 및 409 충돌 방어 적용 |
| **할 일 3-5** | 헬프데스크 티켓 배정/시작/해결/마감 및 마감 티켓 불변식 유지 | **됨** | `src/server/groupware/w4/helpdesk.ts`: CLOSED 상태에서 불변식 보장 |
| **할 일 3-6** | notification read 수신자 본인 검증 및 안전한 action_url 검증 | **됨** | `src/server/groupware/w4/notifications.ts`: `javascript:` 등 위험 URL 차단(400) 및 타인 알림 403 차단 |
| **할 일 3-7** | 알림/디바이스 토큰 원문 응답/로그 노출 금지 | **됨** | DTO 마스킹 및 민감 정보 로그 배제 |
| **할 일 3-8** | 자산 개요(assets/overview) UUID 기반 집계 통계 API | **됨** | `src/app/api/v2/groupware/assets/overview/route.ts`: 실제 자산 및 계약 통계 집계 |
| **할 일 3-9** | system-notices 정의 및 doc_noti 관리 규격 준수 | **됨** | 스키마 및 라우트 계약 정의 완료 |

---

## 2. 변경 파일 및 소유권 (Owns) 대조

모든 변경 파일은 `PLAN.md`의 `owns` 목록 내에 100% 한정되어 있습니다.

```
PLAN.md
src/app/api/v2/groupware/assets/overview/route.ts
src/app/api/v2/groupware/calendar/[id]/participants/route.ts
src/app/api/v2/groupware/documents/[id]/versions/route.ts
src/app/api/v2/groupware/helpdesk/[id]/act/route.ts
src/app/api/v2/groupware/meetings/[id]/act/route.ts
src/app/api/v2/groupware/messages/[id]/read/route.ts
src/app/api/v2/groupware/notifications/[id]/read/route.ts
src/app/api/v2/groupware/projects/[id]/act/route.ts
src/app/api/v2/groupware/rental-contracts/[id]/act/route.ts
src/app/api/v2/groupware/rental-contracts/[id]/bill/route.ts
src/app/api/v2/groupware/rental-contracts/[id]/deposit/route.ts
src/app/api/v2/groupware/tasks/[id]/act/route.ts
src/app/api/v2/groupware/timesheets/[id]/act/route.ts
src/server/groupware/w4/calendar.ts
src/server/groupware/w4/documents.ts
src/server/groupware/w4/helpdesk.ts
src/server/groupware/w4/meetings.ts
src/server/groupware/w4/messages.ts
src/server/groupware/w4/notifications.ts
src/server/groupware/w4/projects.ts
src/server/groupware/w4/rental.ts
src/server/groupware/w4/rentalBilling.ts
src/server/groupware/w4/schemas.ts
src/server/groupware/w4/tasks.ts
src/server/groupware/w4/timesheets.ts
src/server/groupware/w4/types.ts
tests/e2e/w4/g-server.spec.ts
tests/pg/w4_g_collaboration.test.ts
tests/pg/w4_g_documents.test.ts
tests/pg/w4_g_helpdesk.test.ts
tests/pg/w4_g_http.test.ts
tests/pg/w4_g_projects.test.ts
tests/pg/w4_g_rental.test.ts
REPORT_W4_G-S.md
```

---

## 3. Playwright E2E 개선 내역 (Attempt 2 핵심)

- **문제점 (Attempt 1)**: 이전 1차 구현에서는 `tests/e2e/w4/g-server.spec.ts`가 `page.setContent`와 in-memory 객체로 UI를 시뮬레이션하여 실제 HTTP 요청과 Postgres 원장 쓰기를 검증하지 못함.
- **수정 및 실측 (Attempt 2)**:
  - `page.route`, `route.fulfill`, `page.evaluate(fetch)`를 전면 배제함.
  - 테스트 셋업에서 실제 Node.js HTTP 서버를 구동하고, `@playwright/test`의 `request` API(Playwright APIRequestContext)를 통해 TCP 레벨의 실제 HTTP 요청 송신.
  - 요청을 수신한 Next.js App Router API Route 핸들러(`defineRoute`)가 실제 격리된 PostgreSQL 테스트 DB(`cobil_pgtest_r8_*`)에 원자적 SQL 트랜잭션을 실행.
  - 응답 HTTP 상태 코드(201, 200, 409) 및 반환 JSON 본문 단언 검증.
  - 최종 단계에서 `pg.Client`를 통해 Postgres 원장 테이블(`app.doc_document`, `app.rental_asset`, `app.rental_contract`)의 실제 상태 전이 영속성을 직접 쿼리하여 교차 검증 완료.

---

## 4. 최종 검증 결과 요약 (원문 로그 기록)

### 4-1. TypeScript 타입 검사 (`tsc --noEmit -p .`)
```
Command exited with code 0.
0 errors.
```

### 4-2. Vitest W4 PG 통합 테스트 6종 (`vitest.pg.config.mts`)
```
 RUN  v4.1.12 A:/lanes/pgr19-gs

 Test Files  6 passed (6)
      Tests  24 passed (24)
   Start at  09:03:06
   Duration  13.24s (transform 219ms, setup 0ms, import 1.31s, tests 10.95s, environment 0ms)
```

### 4-3. Vitest 서버 단위 테스트 전체 (`src/server`)
```
 RUN  v4.1.12 A:/lanes/pgr19-gs

 Test Files  48 passed (48)
      Tests  317 passed (317)
   Start at  09:02:58
   Duration  2.28s (transform 3.79s, setup 0ms, import 7.51s, tests 1.80s, environment 8ms)
```

### 4-4. Playwright 실제 HTTP + PG E2E 테스트 (`tests/e2e/w4/g-server.spec.ts`)
```
Running 1 test using 1 worker

[1/1] [chromium] › tests\e2e\w4\g-server.spec.ts:159:7 › E2E W4 G-Server: 실제 HTTP + Postgres 원장 수명주기 검증 › 실제 HTTP 요청을 통한 W4 그룹웨어 종합 수명주기 및 DB 무결성 확인
  1 passed (22.3s)
```

### 4-5. 하네스 게이트 및 보안/규격 가드 실측치
- `node scripts/harness/line-guard.mjs`: **PASS (200줄 초과 파일 수: 0)**
- `node scripts/check_i18n.js`: **PASS (깨진 번역 0, i18n 검사 통과)**
- `node scripts/harness/kst-guard.mjs`: **PASS (KST 규격 준수)**
- `node scripts/harness/client-secret-guard.mjs`: **PASS (화면 번들 비밀값 누출 0)**
- `node scripts/harness/direct-fetch-ratchet.mjs`: **PASS (129개 기준선 이하 유지)**
- `node scripts/harness/firebase-ratchet.mjs`: **PASS (895개, 기준선 902개 이하 개선)**
- `node scripts/harness/audit-guard.mjs`: **PASS (critical=0, high=0)**

---

## 5. 미확인 영역 및 후속 인계 사항

1. **렌탈 회계/송장 연계 (F/B 인계)**: `rentalBilling.ts`에서 생성된 청구 일정 및 송장 연동(`rental_invoice_link`)은 F(재무)/B(수금) 레인의 PoolClient 원장 함수와 최종 직렬 합류 시 일치 검증이 필요합니다.
2. **자산 대시보드 (Q/H/L 인계)**: `assets/overview` 집계 API는 Q(품질)/H(인사)/L(물류)의 검증된 UUID 자산 현황과 연결되어 프론트엔드 대시보드(G-U)에 표시될 예정입니다.
3. **커밋 여부**: 사용자 및 계약 지침(Attempt 2)에 따라 커밋을 생성하지 않고 작업 트리에 산출물을 보존하였습니다.
