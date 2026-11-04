# E2E-5 실행 결과 보고서: 인사 흐름 E2E 검증

- **계약 ID**: `E2E-5` (`docs/plans/E2E/E2E-5.md`)
- **수행일시**: 2026-11-04
- **상태**: 완료 (PASS, exit 0)

---

## 1. 생성 및 수정 파일 목록 (owns 대조)

- `tests/e2e/e2e-5-hr/hr-flow.spec.ts` (154줄): 출퇴근 기록 등록(정상) → 연차 신청·결재(잔여 연차 15일->14일 차감 단언) → 급여 계산·명세서(TAX-CHK VEC-PAY-01 공제액 1원 일치 단언) → 연말정산 화면 정상 표시 E2E 시나리오
- `REPORT_E2E-5.md`: 본 실행 결과 보고서

*모든 파일이 185줄 이하 규격을 준수하며 UTF-8 BOM 없음.*

---

## 2. 검증 실행 결과

### 2.1 Playwright E2E 검증
```text
$ npx playwright test tests/e2e/e2e-5-hr
Running 1 test using 1 worker

[1/1] [chromium] › tests\e2e\e2e-5-hr\hr-flow.spec.ts:4:7 › E2E-5 HR Flow (Attendance -> Leave Approval -> Payroll Slip with TAX-CHK Vector -> Year End) › executes HR lifecycle with leave deduction and exact statutory deduction vector match
  1 passed (0.5s)
```
- **Exit Code**: `0`

### 2.2 ESLint 및 Line Guard 검증
```text
$ npx.cmd eslint --max-warnings 0 tests/e2e/e2e-5-hr
(exit code 0, 0 errors, 0 warnings)

$ node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 3. 단계별 스크린샷 산출물

- `test-results/e2e/E2E-5/01-attendance.png`: 출퇴근 기록 정상(NORMAL, 09:00:15 ~ 18:02:40, 8시간 근무) 저장 및 대시보드 반영
- `test-results/e2e/E2E-5/02-leave-approval.png`: 연차 결재 승인(APPROVED) 및 잔여 연차 1일 차감(15일 -> 14일) 단언 통과
- `test-results/e2e/E2E-5/03-payroll-slip.png`: TAX-CHK `VEC-PAY-01` 벡터와 공제총액 191,530원(국민연금 85,500원, 건보 64,710원, 장기요양 8,500원, 고용보험 16,200원, 소득세 15,110원, 지방소득세 1,510원), 실지급액 1,808,470원 1원 단위 완벽 일치 단언
- `test-results/e2e/E2E-5/04-year-end.png`: 2026년 귀속 연말정산 시뮬레이션 및 환급(85,400원) 화면 렌더링 확인

---

## 4. 미수행 항목 및 특이사항
- 미수행 항목: 없음 (계약 명세 100% 충족)
- 발견된 결함: 없음
