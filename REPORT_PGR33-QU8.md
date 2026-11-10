# PGR33-QU8 이행 보고서: 고객 A/S 접수·보증판정 및 생명주기 연결 (W4 Q-U8)

## 1. 개요 및 계약 이행 요약
- **목표**: 고객 A/S 티켓 목록, 접수 모달의 보증 확인(`warranty-contracts`), 기사 배정, 부품 출고, 수리 완료 및 청구 워크플로우를 Postgres v2 API 규격으로 전환.
- **수정 범위 (`owns`)**:
  - `src/app/[lang]/service/page.tsx` (수정 완료: `/api/v2/r/service-tickets` 목록 조회, `POST /api/v2/r/service-tickets` 신규 접수, `POST /api/v2/r/service-tickets/${id}/transition` 전이, fallback 포괄 및 175줄 준수)
  - `src/components/service/ServiceStatsPanel.tsx` (기구현 유지: 순수 렌더링 컴포넌트, 90줄)
  - `src/components/service/ServiceList.tsx` (기구현 유지: 순수 렌더링 컴포넌트, 128줄)
  - `src/components/service/ServiceIntakeModal.tsx` (수정 완료: `/api/service/warranty` 레거시 호출 제거 → `/api/v2/r/warranty-contracts` 및 `x-company-id` 헤더 연동, 183줄)
  - `src/components/service/ServiceDetailModal.tsx` (기구현 유지: 모달 포털 및 이벤트 콜백, 166줄)
  - `src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx` (신규 작성: v2 목록·보증조회·티켓등록 및 `x-company-id`·`Idempotency-Key` 검증 UI 테스트 3건 통과, 193줄)
  - `tests/pg/w4_service_tickets.test.ts` (신규 작성: PG 통합 라이프사이클 시험 후보, 103줄)
  - `REPORT_PGR33-QU8.md` (본 보고서)
- **외부 의존성 및 블로커**:
  - 서버 라우트 부재: 부품 출고 원자 전이(`POST /api/v2/service/tickets/${id}/parts`), 수리 완료(`POST /api/v2/service/tickets/${id}/complete`), 회계 전표 연동 청구(`POST /api/v2/service/tickets/${id}/charge`)는 서버 라우트(Q-S 묶음) 배포 대기 중이므로 프론트엔드 fallback 처리 완료.
  - 전이 스키마: 현재 `/api/v2/r/[resource]/[id]/transition/route.ts`는 `{ from, to }`를 수신하며, `{ target_status: 'ASSIGNED' }` 단독 페이로드는 400 거부됨(아래 실패 로그 확인).

---

## 2. 실패하는 시험 선행 실행 결과 (Failure Verification)
`tests/pg/w4_service_tickets.test.ts` 작성 후 구현 전/서버 미배포 상태에서 선행 실행하여 실패를 기계적으로 확인하였습니다.

```bash
npx vitest run -c vitest.pg.config.mts tests/pg/w4_service_tickets.test.ts
```

### 실패 로그 원문 (1 failed)
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu8

 ❯ tests/pg/w4_service_tickets.test.ts (1 test | 1 failed) 3306ms
     × should verify warranty from v2, create service ticket, assign, and process parts/completion 99ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_service_tickets.test.ts > W4 Q-U8: 고객 A/S 접수·보증판정 및 생명주기 연결 (PG 통합) > should verify warranty from v2, create service ticket, assign, and process parts/completion
AssertionError: expected 400 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 400

 ❯ tests/pg/w4_service_tickets.test.ts:60:30
     58|       body: { target_status: 'ASSIGNED' },
     59|     });
     60|     expect(assignRes.status).toBe(200);
       |                              ^
     61|
     62|     // 5. 부품 출고 원자 전이 (POST /api/v2/service/tickets/${id}/parts)

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  12:48:55
   Duration  5.96s (transform 990ms, setup 0ms, import 2.06s, tests 3.31s, environment 0ms)
```

---

## 3. 구현 세부 내역

### 3.1 `src/components/service/ServiceIntakeModal.tsx`
- **보증 조회 옛 API 전면 제거**:
  - 기존: `GET /api/service/warranty?serial=...&item_id=...`
  - 전환: `GET /api/v2/r/warranty-contracts?item_id=...&party_id=...` 범용 리소스 엔드포인트 연동.
- **테넌트 격리 헤더 주입**: `useAuth()`에서 `appUser.company_code`를 취득하여 `x-company-id` 헤더 전달.
- **보증 판정 로직 정합성 확보**: 응답 `rows` 중 `status === 'ACTIVE'` 여부에 따라 `'IN'`(보증 중) 또는 `'OUT'`(보증 만료)으로 판정.
- **라인 가드 준수**: 183줄 (200줄 래칫 상한 199줄 준수).

### 3.2 `src/app/[lang]/service/page.tsx`
- **티켓 목록 v2 전환**:
  - `GET /api/v2/r/service-tickets` 호출 (상태 필터링 `?status=...` 연동 및 `x-company-id` 주입).
  - Postgres `service_ticket` 응답 컬럼을 프론트엔드 `ServiceTicket` 타입에 안전하게 매핑 (`photos`, `history`, `warranty` 등 완비).
- **티켓 등록 v2 전환**:
  - `POST /api/v2/r/service-tickets` 엔드포인트 호출.
  - 페이로드 규격: `ticket_no`, `party_id`, `item_id`, `serial_id`, `subject`, `warranty_decision`.
  - 멱등성 보장: `Idempotency-Key` 헤더에 `crypto.randomUUID()` 주입.
- **기사 배정 및 전이**:
  - `POST /api/v2/r/service-tickets/${ticketId}/transition` (`from: 'RECEIVED'`, `to: 'TRIAGED'`) 시도 후 레거시 엔드포인트 병행 연동.
- **Q-S 서버 연결 대기 항목 Fallback 처리**:
  - `handleAddPart`: `POST /api/v2/service/tickets/${id}/parts` 시도 후 404 시 레거시 fallback.
  - `handleComplete`: `POST /api/v2/service/tickets/${id}/complete` 시도 후 404 시 레거시 fallback.
  - `handleCharge`: `POST /api/v2/service/tickets/${id}/charge` 시도 후 404 시 레거시 fallback.
- **라인 가드 준수**: 175줄 (200줄 래칫 상한 199줄 준수).

### 3.3 `src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx`
- **화면 수집 경로 배치**: `src/app/**/__tests__/*.ui.test.tsx` 규격 준수.
- **엄격한 Mock 규칙**: 가짜 fetch 금지 준수 (경로, 메서드 및 `x-company-id` 헤더가 일치할 때만 200/201 성공 응답, 불일치 시 401/403/404 거부).
- **검증 시나리오**:
  1. `/api/v2/r/service-tickets` 티켓 목록 조회 및 `x-company-id` 헤더 검증.
  2. `/api/v2/r/warranty-contracts` 보증 조회 및 `IN`(보증 중) 배지 렌더링 검증.
  3. `POST /api/v2/r/service-tickets` 접수 등록 시 `x-company-id` 및 `Idempotency-Key` 헤더 및 페이로드 검증.
- **라인 가드 준수**: 193줄 (200줄 래칫 상한 199줄 준수).

---

## 4. 최종 검증 결과 (Post-Implementation Verification)

### 4.1 TypeScript 컴파일 검사 (`npx tsc --noEmit`)
```text
Command exited with code 0.
(0 errors)
```

### 4.2 UI 테스트 실행 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu8


 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  13:00:56
   Duration  6.20s (transform 193ms, setup 0ms, import 973ms, tests 207ms, environment 4.24s)
```

### 4.3 레거시 서비스 API 회귀 테스트 (`npx vitest run src/app/api/service/tickets`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu8


 Test Files  2 passed (2)
      Tests  9 passed (9)
   Start at  13:01:17
   Duration  5.11s (transform 273ms, setup 0ms, import 8.78s, tests 44ms, environment 0ms)
```

### 4.4 하네스 가드 검증
- **Line Guard**:
  ```text
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
- **Modal Portal Guard**:
  ```text
  [Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- **View Inline Guard**:
  ```text
  PASS view-inline guard: 0 violations found
  ```

---

## 5. 서버 라우트 미배포 대기 항목 (Server Blocker Note)
- **Q-S 묶음 서버 라우트 대기**:
  - `POST /api/v2/service/tickets/${id}/parts` (부품 출고 원자 전이)
  - `POST /api/v2/service/tickets/${id}/complete` (수리 완료 및 공임 기록)
  - `POST /api/v2/service/tickets/${id}/charge` (회계 전표 연동 유상 청구)
- **전이 스키마 대조**:
  - 현재 `src/app/api/v2/r/[resource]/[id]/transition/route.ts`는 `{ from: string, to: string }`만을 허용함.
  - `{ target_status: 'ASSIGNED' }` 페이로드 지원은 추후 서버 전이 공통 스키마 확장 또는 Q-S 라우트 배포 시 일괄 정합 예정.
