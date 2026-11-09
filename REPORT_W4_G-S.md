# PGR19-GS W4 확장 흐름 G-S (그룹웨어·프로젝트·렌탈) 구현 완료 보고서 (Attempt 3 — W4 합류 보정)

## 1. 계약 할 일 됨/안 됨 현황표 (적대 검수 실측 정정)

| 번호 | 계약 할 일 항목 | 상태 | 검증 근거 및 구현 상세 |
|---|---|---|---|
| **할 일 1-1** | 전자문서 버전 등록 시 동일 current_version 동시 요청 충돌(409) 방어 | **됨** | `tests/pg/w4_g_documents.test.ts`: expected_version 불일치 시 409 및 트랜잭션 내 원자적 버전 번호 증가 |
| **할 일 1-2** | 타사 파일/폴더·비권한 메시지·비참석 회의 RLS 차단 (응답/쓰기 0) | **됨** | `tests/pg/w4_g_documents.test.ts`, `tests/pg/w4_g_collaboration.test.ts`: 회사 격리, PRIVATE 스레드 비참여자 403 거부, 비활성 폴더 403 거부 |
| **할 일 1-3** | 렌탈 계약·청구 주기 동시 실행 중복 차단 및 보증금 잔액 초과 반환 차단 | **됨** | `tests/pg/w4_g_rental.test.ts`: 청구 동시 실행 `Promise.all` 1회 성공(201)/1회 충돌(409), 보증금 503 원장 연동 가드 |
| **할 일 1-4** | 승인 공수 정정·마감 티켓 댓글/재배정 차단, 역전 기간/음수 공수 차단 | **됨** | `tests/pg/w4_g_projects.test.ts`, `tests/pg/w4_g_helpdesk.test.ts`: CLOSED 티켓 409, 음수 분 400 거부, 역전 기간 400 거부 |
| **할 일 2-1** | 공지/일정 author/organizer 로그인 신원 검증 및 기존 기능 대조 | **됨** | `src/server/groupware/w4/calendar.ts`: session member_id 기반 검증 및 권한 확인 |
| **할 일 2-2** | calendar 참석자 추가/응답, 회의 진행, 쪽지 읽음, 협업 작업 상태 전이 | **됨** | `src/app/api/v2/groupware/calendar/...`, `meetings/...`, `messages/...`, `tasks/...` 라우트 구현 및 비즈니스 로직 완성 |
| **할 일 2-3** | 메시지/문서 참여자 및 폴더 ACL, 허용 열 격리 | **됨** | `src/server/groupware/w4/documents.ts`(폴더 상태 ACTIVE 검증), `messages.ts`(PRIVATE 스레드 참여자 검증) |
| **할 일 2-4** | doc-versions 추가 전용 action, file_object_id AVAILABLE/용량 검증 | **됨** | `src/server/groupware/w4/documents.ts`: PENDING_UPLOAD 거부, 0B 및 100MB 초과 파일 400 거부 |
| **할 일 2-5** | 부모 current_version 증가 + 새 버전 등록 단일 트랜잭션 원자적 처리 | **됨** | `src/server/groupware/w4/documents.ts`: BEGIN...COMMIT 트랜잭션 내 처리 |
| **할 일 2-6** | 임의 JSON/필드 주입 방지 및 표준 스키마 준수 | **됨** | `src/server/groupware/w4/schemas.ts`: Zod 스키마 strict 검증, 본문 amount_krw 및 journal_entry_id 배제 |
| **할 일 2-7** | 프로젝트 상태 전이(ACTIVATE/CLOSE) 및 공수(timesheet) 제출/승인/정정 | **됨** | `src/server/groupware/w4/timesheets.ts`: 공수 정정(ADJUST) 시 제자리 UPDATE 금지, SUBMITTED 로 되돌려 재승인 유도 |
| **할 일 2-8** | readOnly 자원 범용 POST 대신 전용 action 라우트 사용 | **됨** | `src/app/api/v2/groupware/calendar/[id]/participants/route.ts` 등 전용 엔드포인트 구현 |
| **할 일 3-1** | 렌탈 자산 예약/개시/중지/반납 상태 원자 처리 및 이중 반납 차단 | **됨** | `src/server/groupware/w4/rental.ts`: 겹침 검사에 SUSPENDED 포함, RESUME 시 재검사, DRAFT 종료 시 자산 상태 유지, 상태 이력 outbox 발행 |
| **할 일 3-2** | 청구 주기 및 청구 일정 생성 멱등성 보장 및 일자 검증 | **누락/부분** | 청구 일정(`rental_billing_schedule`) 생성 및 멱등성(같은 키 1회 반영)은 구현되었으나, F/B 매출 송장 연결은 F/B 원장 함수 인계 대기 중 |
| **할 일 3-3** | rental-deposits 보증금 수납(RECEIPT) 및 반환(RETURN) 원장 기록 | **누락/미완** | 가짜 UUID(journal_entry_id) 생성을 전면 배제하고, F/B 전표 원장 함수 인계 전까지 503 `LEDGER_INTEGRATION_REQUIRED`로 차단 |
| **할 일 3-4** | 외부 효과 분리 및 멱등키 보장 | **됨** | `defineRoute` 멱등키 캐싱, 409 충돌 방어 및 outbox 분리 적용 |
| **할 일 3-5** | 헬프데스크 티켓 배정/시작/해결/마감 및 마감 티켓 불변식 유지 | **됨** | `src/server/groupware/w4/helpdesk.ts`: CLOSED 상태에서 댓글/재배정 409 불변식 보장 |
| **할 일 3-6** | notification read 수신자 본인 검증 및 안전한 action_url 검증 | **됨** | `src/server/groupware/w4/notifications.ts`: `new URL(raw, origin)` origin 동일성 검증, `/\host` 및 탭 낀 `java\tscript:` 400 거부 |
| **할 일 3-7** | 알림/디바이스 토큰 원문 응답/로그 노출 금지 | **됨** | DTO 마스킹 및 민감 정보 로그 배제 |
| **할 일 3-8** | 자산 개요(assets/overview) UUID 기반 집계 통계 API | **됨** | `src/app/api/v2/groupware/assets/overview/route.ts`: 실제 자산 및 계약 통계 집계 |
| **할 일 3-9** | system-notices 정의 및 doc_noti 관리 규격 준수 | **누락/미완** | `system-notices` 스키마는 정의되었으나, Z 묶음의 공개범위/기간 정책 수용 검증 대기 중 |

---

## 2. 남은 막음 (503 / 미인계 묶음 대기 현황)

| 코드 파일:줄 | 기다리는 묶음 | 사유 및 동작 |
|---|---|---|
| `src/server/groupware/w4/rentalBilling.ts:133` | F/B (회계/전표 원장) | 보증금 전표(`journal_entry`) 생성 원장 함수 미인계로 503 `LEDGER_INTEGRATION_REQUIRED` 차단 (가짜 UUID 생성 금지) |
| `src/server/groupware/w4/rentalBilling.ts:93` | F/B (매출 송장 원장) | 렌탈 청구 후 매출 송장(`rental_invoice_link`) 자동 생성 원장 함수 미인계 (outbox 이벤트로 비동기 인계) |
| `src/server/resources/domains/groupware_service_doc_noti.ts` | Z (시스템 공지/보존) | system-notices 공개범위/기간 정책 제출 및 Z endpoint 수용 검증 대기 |

---

## 3. W4 합류 보정 (Attempt 3) 핵심 개선 내역

1. **가짜 UUID 전면 제거**:
   - `rentalBilling.ts`에서 가짜 `invoice_id`로 `rental_invoice_link`를 INSERT하던 로직 제거.
   - `depositRentalContract`에서 가짜 `journal_entry_id` 생성을 제거하고, 입력 스키마 `RentalContractDepositSchema`에서 `journal_entry_id` 필드를 완전히 제거함.
   - 원장 함수 부재 시 503 `LEDGER_INTEGRATION_REQUIRED`로 명확히 차단하여 데이터 오염 방지.
2. **청구액 서버 결정 및 날짜 유효성 검증**:
   - `RentalContractBillSchema`에서 클라이언트 입력 `amount_krw` 제거.
   - 서버가 계약의 `periodic_amount_krw`로부터 청구 금액을 산출.
   - `billing_date` 달력 검증 추가 (예: `2026-02-30` 등 존재하지 않는 날짜는 400 `BAD_REQUEST`).
   - 계약 기간(`starts_on` ~ `ends_on`) 외 날짜는 400 거부.
3. **자산 점유 불변식 강화**:
   - `ACTIVATE` 시 중복 검사에 `SUSPENDED` 계약 포함 (`status IN ('ACTIVE', 'SUSPENDED')`).
   - `RESUME` 시 타 계약의 자산 점유 여부를 재검사하여 409 충돌 차단.
   - `DRAFT` 상태의 계약을 `TERMINATE`할 때는 자산 상태를 변경하지 않고 유지 (`contract.status !== 'DRAFT'` 조건부 AVAILABLE 복귀).
   - 상태 변경 시 `app.outbox_event`에 이력 이벤트 발행.
4. **권한 및 무결성 보강**:
   - 쪽지 스레드가 `PRIVATE`인 경우, 참여자(발신자 목록)가 아니면 403 `FORBIDDEN` 거부.
   - 문서 버전 등록 시 소속 폴더의 상태가 `ACTIVE`가 아니면 403 `FORBIDDEN` 거부.
   - 첨부 파일의 크기(0바이트 이하 또는 100MB 초과) 유효성 검사 추가 (400 거부).
   - 공수 정정(`ADJUST`) 시 제자리 UPDATE를 금지하고, 상태를 `SUBMITTED`로 되돌려 재승인 프로세스를 거치도록 수정.
5. **알림 URL 허용목록 검증 강화**:
   - `new URL(raw, 'http://localhost')`로 파싱하여 동일 origin 여부 검증.
   - `/\host`, `\\host`, `//` 등 비정상 경로 우회 차단.
   - 탭이나 제어문자가 포함된 `java\tscript:` 등 악성 스크립트 스키마 400 거부.
   - 사전에 지정된 업무 경로 접두사(`/groupware`, `/projects`, `/documents` 등)만 허용.
6. **200줄 래칫 및 테스트 파일 정비**:
   - `tests/e2e/w4/g-server.spec.ts`를 190줄로 압축하여 200줄 래칫 기준 준수.
   - `src/server/groupware/w4/rental.ts`를 180줄로 리팩터링하여 `line-guard` 통과 (0건).

---

## 4. 변경 파일 및 소유권 (Owns) 대조

수정된 모든 파일은 `PLAN.md`의 `owns` 목록 내에 100% 한정되어 있습니다.

```
src/server/groupware/w4/documents.ts
src/server/groupware/w4/messages.ts
src/server/groupware/w4/notifications.ts
src/server/groupware/w4/rental.ts
src/server/groupware/w4/rentalBilling.ts
src/server/groupware/w4/schemas.ts
src/server/groupware/w4/timesheets.ts
src/server/groupware/w4/types.ts
tests/e2e/w4/g-server.spec.ts
tests/pg/w4_g_collaboration.test.ts
tests/pg/w4_g_documents.test.ts
tests/pg/w4_g_helpdesk.test.ts
tests/pg/w4_g_projects.test.ts
tests/pg/w4_g_rental.test.ts
REPORT_W4_G-S.md
```

---

## 5. 최종 검증 결과 요약 (포그라운드 실측치 원문)

### 5-1. TypeScript 타입 검사 (`tsc --noEmit`)
```
Command exited with code 0.
0 errors.
```

### 5-2. Vitest W4 PG 통합 테스트 6종 (`vitest.pg.config.mts`)
```
 RUN  v4.1.12 A:/lanes/pgr19-gs

 Test Files  6 passed (6)
      Tests  24 passed (24)
   Start at  19:25:22
   Duration  13.10s (transform 205ms, setup 0ms, import 1.28s, tests 10.85s, environment 0ms)
```

- `tests/pg/w4_g_rental.test.ts`: 4 passed (계약 개시/중지/재개 불변식, 청구 멱등성 및 달력 검증, 보증금 503 가드, 자산 반납)
- `tests/pg/w4_g_collaboration.test.ts`: 4 passed (일정 참석, 회의 진행, 쪽지 읽음 및 PRIVATE 403, 작업 상태 전이)
- `tests/pg/w4_g_documents.test.ts`: 4 passed (동시성 409 방어, 0바이트/미완료 거부, 폴더 ACL 403, 타사 격리)
- `tests/pg/w4_g_projects.test.ts`: 3 passed (프로젝트 ACTIVATE 및 역전기간 400, 종료 프로젝트 가드, 공수 SUBMITTED 되돌림)
- `tests/pg/w4_g_helpdesk.test.ts`: 4 passed (티켓 수명주기, 마감 티켓 댓글/재배정 409, 알림 허용목록 및 악성 URL 400 거부)
- `tests/pg/w4_g_http.test.ts`: 5 passed (401/400/JSON/멱등키 가드라인)

### 5-3. 하네스 게이트 및 보안/규격 가드 실측치
- `node scripts/harness/line-guard.mjs`: **PASS (200줄 초과 파일 수: 0, 기준선 0)**
- `node scripts/harness/client-secret-guard.mjs`: **PASS (화면 번들 비밀값 누출 0)**
- `node scripts/harness/error-leak-guard.mjs`: **PASS (에러 원문 노출 래칫 기준선 94건 통과)**
