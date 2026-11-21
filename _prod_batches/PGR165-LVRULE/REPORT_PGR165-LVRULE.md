# REPORT_PGR165-LVRULE

## 1. §1 실패 확인(구현 전)
- `src/lib/hr/leaveRequestRules.test.ts`: `Error: Cannot find module './leaveRequestRules' imported from A:/lanes/pgr164-lvhol/src/lib/hr/leaveRequestRules.test.ts` (exit 1)
- `tests/pg/pg_leave_request_unify.test.ts`: 6 failed (6)
  - `범용 생성은 남의 직원 본문이든 아니든 405 CREATE_NOT_ALLOWED, 행 0`: `expected [ 201, undefined ] to deeply equal [ 405, 'CREATE_NOT_ALLOWED' ]`
  - `범용 수정은 DRAFT 라도 405 METHOD_NOT_ALLOWED, 값 그대로`: `expected [ 200, undefined ] to deeply equal [ 405, 'METHOD_NOT_ALLOWED' ]`
  - `범용 DRAFT→SUBMITTED 도 본인 신청과 같은 정책 검사...`: `expected [ 200, undefined ] to deeply equal [ 403, 'LEAVE_TYPE_NOT_REQUESTABLE' ]`
  - `본인 신청 모양 오류는 코드 있는 400·행 0...`: `expected [ 400, 'VALIDATION_ERROR' ] to deeply equal [ 400, 'LEAVE_RANGE_INVALID' ]`
  - `본인 목록 display_status...`: `expected { ... } to match object { status: 'SUBMITTED', cancelled: false, display_status: 'SUBMITTED' }`
  - `신청 가능 정책 목록도 같은 규칙...`: `duplicate key value violates unique constraint "leave_policy_company_id_code_valid_from_key"`

## 2. 바꾼 파일별 줄 수 변화
- `src/lib/hr/leaveRequestRules.ts`: 신규 37줄
- `src/lib/hr/leaveRequestRules.test.ts`: 신규 62줄
- `src/server/hr/leave/requestRules.ts`: +18/-6, +7/-5 등 순증 +14줄 (총 131줄)
- `src/server/hr/leave/balance.ts`: +7/-10줄 (총 185줄)
- `src/app/api/v2/hr/me/leave-requests/route.ts`: +8/-17줄
- `src/server/resources/types.ts`: +1/-0줄
- `src/app/api/v2/r/[resource]/route.ts`: +3/-0줄 (총 184줄)
- `src/server/resources/domains/hr_approval_hr2.ts`: +1/-4줄 (총 189줄)
- `tests/pg/pg_leave_request_unify.test.ts`: 신규 132줄
- `tests/pg/pgr3_7_hr_flow.test.ts`: +27/-18줄
- `tests/pg/w4_h_attendance_leave.test.ts`: +7/-4줄

## 3. verify 각 단계 결과
- 단위/UI 시험 (`npx vitest run src/lib/hr/leaveRequestRules.test.ts src/server/resources/domains/hr_approval_hr2.hooks.test.ts src/components/hr/__tests__/hrLeave.ui.test.tsx`): Test Files 2 passed (2), Tests 10 passed (10) (exit 0)
- PG 시험 (`npx vitest run -c vitest.pg.config.mts ...` 12개 파일):
  - 11개 기존/연관 파일: 11 passed (11), 58 passed (58)
  - `tests/pg/pg_leave_request_unify.test.ts` (유니크 키 충돌 수정 후 재실행): Test Files 1 passed (1), Tests 6 passed (6) (exit 0)
- `npx tsc --noEmit -p tsconfig.json`: exit 0
- `node scripts/harness/line-guard.mjs`: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)` PASS (exit 0)
- `node scripts/harness/error-leak-guard.mjs`: `[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)` PASS (exit 0)
- `npm run lint`: `[lint-flat] errors=0 warnings=217 max=220` (exit 0)

## 4. `wc -l` 결과
```
  185 src/server/hr/leave/balance.ts
  131 src/server/hr/leave/requestRules.ts
  189 src/server/resources/domains/hr_approval_hr2.ts
  184 src/app/api/v2/r/[resource]/route.ts
  689 total
```

## 5. 남은 막음
| 막힌 것 | 파일:줄 | 기다리는 것 |
|---|---|---|
| 관리자 휴가 대리 등록 폼이 범용 생성을 불러 405 를 받는다 | src/components/hr/HrLeaveFormModal.tsx:24 | H 화면 세션이 폼을 내리고 조정 화면으로 바꾼다(D3) |
