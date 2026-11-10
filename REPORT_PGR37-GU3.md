# PGR37-GU3 구현 보고서: 사내 헬프데스크 티켓 및 FAQ·댓글 v2 연결

## 1. 개요
- **배치명**: PGR37-GU3
- **계약 번들**: W4 화면 연결 — [G-U3] 헬프데스크 티켓 및 FAQ·댓글 연결 계약
- **목표**: 사내 헬프데스크 티켓 접수, 상태 전이, 댓글 등록 및 FAQ 조회를 v2 자원 및 act 전용 엔드포인트로 100% 안착

---

## 2. 실패하는 시험 후보 및 초기 실패 확인 (TDD Red)

### 실패하는 시험 후보
- 파일: `tests/pg/w4_g_helpdesk.test.ts`
- 테스트명: `should create helpdesk ticket, transition status, and append comment via v2`
- 주요 단언:
  - `expect(ticketRes.status).toBe(201)` (POST `/api/v2/r/helpdesk-tickets`)
  - `expect(commentRes.status).toBe(201)` (POST `/api/v2/r/helpdesk-comments`)
  - `expect(actRes.status).toBe(200)` (POST `/api/v2/groupware/helpdesk/${ticketId}/act` action: ASSIGN)
  - `expect(actRes.body.status).toBe('ASSIGNED')`

### 초기 실패 원문 로그
```
 FAIL  tests/pg/w4_g_helpdesk.test.ts > W4 G-S: 헬프데스크 티켓 수명주기·댓글 불변식 및 알림 읽음 보안 검증 > should create helpdesk ticket, transition status, and append comment via v2
AssertionError: expected undefined to be 'ASSIGNED' // Object.is equality

- Expected:
"ASSIGNED"

+ Received:
undefined

 ❯ tests/pg/w4_g_helpdesk.test.ts:197:41
    195|     );
    196|     expect(actRes.status).toBe(200);
    197|     expect((actRes as any).body.status).toBe('ASSIGNED');
       |                                         ^
    198|   });
    199| });
```

---

## 3. 수정한 파일 목록 (owns 대조)

| 파일 경로 | owns 포함 여부 | 수정 내용 |
|---|:---:|---|
| `tests/pg/w4_g_helpdesk.test.ts` | O | 실패하는 시험 후보 추가 후 정상 파싱 및 200/201/ASSIGNED 단언 통과 (198줄 유지) |
| `src/components/helpdesk/__tests__/helpdesk.ui.test.tsx` | O | mock fetch에서 경로, 메서드, `x-company-id` 헤더 검증 강화 (192줄 유지) |
| `src/components/helpdesk/HelpdeskMain.tsx` | O | 티켓 생성 시 재시도 멱등키(`Idempotency-Key`) 헤더 전달 지원 |
| `src/components/helpdesk/HelpdeskIntakeModal.tsx` | O | 티켓 등록 시 폼 입력 단위 재시도 멱등키(`intakeKeyRef`) 보존 및 전송 |
| `src/components/helpdesk/HelpdeskDetailModal.tsx` | O | 티켓 상태 전이 및 댓글 등록 시 재시도 멱등키 보존 로직 추가 |
| `REPORT_PGR37-GU3.md` | O | 본 보고서 파일 신규 작성 |

owns 밖 파일 수정: **0건 (Only owns 준수)**

---

## 4. 변경 세부 내용

1. **테스트 강화 (`tests/pg/w4_g_helpdesk.test.ts`)**:
   - `POST as resourcePostRoute`를 연동하여 POST `/api/v2/r/helpdesk-tickets` 201 생성 확인
   - 생성된 티켓에 대해 POST `/api/v2/r/helpdesk-comments` 201 댓글 등록 확인
   - POST `/api/v2/groupware/helpdesk/${id}/act` action: ASSIGN 전이 200 및 `status: ASSIGNED` 검증 완료
   - 파일 200줄 래칫 가드 준수를 위해 198줄로 정밀 관리

2. **UI 테스트 모의 검증 강화 (`src/components/helpdesk/__tests__/helpdesk.ui.test.tsx`)**:
   - 사장님 규칙 반영: 요청 내용과 무관한 성공 반환 금지
   - `/api/v2/r/helpdesk-comments` 호출 시 올바른 `x-company-id` 헤더('11111111-1111-4111-8111-111111111111') 및 메서드 일치 여부를 검사하여 불일치 시 403 반환하도록 강화

3. **멱등키 보존 규격 준수 (`HelpdeskDetailModal`, `HelpdeskIntakeModal`, `HelpdeskMain`)**:
   - 재시도 요청 시 매 클릭마다 새 UUID를 발급하지 않고, 동일 작업 재시도일 경우 동일한 `Idempotency-Key` 헤더를 유지하도록 `useRef` 기반 멱등키 보존 적용

---

## 5. 최종 검증 결과

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
- 결과: **0 에러 (exit 0)**

### 2) 헬프데스크 PG 통합 시험 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_g_helpdesk.test.ts`)
```
 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  20:59:49
   Duration  4.29s (transform 600ms, setup 0ms, import 1.07s, tests 2.95s, environment 0ms)
```
- 결과: **5 passed (exit 0)**

### 3) 헬프데스크 UI 컴포넌트 시험 (`npx vitest run -c vitest.ui.config.mts src/components/helpdesk/__tests__/helpdesk.ui.test.tsx`)
```
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  21:02:27
   Duration  14.16s (transform 271ms, setup 0ms, import 1.96s, tests 152ms, environment 10.13s)
```
- 결과: **2 passed (exit 0)**

### 4) 헬프데스크 단위 시험 (`src/components/helpdesk/helpdeskUi.test.ts`, `src/lib/helpdesk/ticketTransitions.test.ts`)
```
 Test Files  2 passed (2)
      Tests  11 passed (11)
   Start at  21:02:58
   Duration  1.09s (transform 118ms, setup 0ms, import 223ms, tests 18ms, environment 0ms)
```
- 결과: **11 passed (exit 0)**

### 5) 하네스 가드 검사
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (exit 0)
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found` (exit 0)
- `node scripts/harness/line-guard.mjs`:
  `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (exit 0)

---

## 6. 미해결 항목 및 특이사항
- **처리하지 못한 항목**: 없음 (PLAN.md의 모든 지침 100% 이행)
- **작업 중 발견했으나 고치지 않은 항목**: 없음 (owns 범위 엄격 준수, 커밋 및 push 수행하지 않음)
