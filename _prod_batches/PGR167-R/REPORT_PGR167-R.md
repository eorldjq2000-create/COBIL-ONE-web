# REPORT_PGR167-R

## §0 재시도(attempt 2) 및 §1~§3 결과
- **§0**: `src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx:141` 의 `findByRole('alert')` 단언 기대 문자열을 `'하루는 1~8시간, 여러 날은 8시간 단위로 입력하세요.'` 로 복원.
- **§1**:
  - `src/components/hr/__tests__/hrLeaveSubmit.ui.test.tsx`: 9건 모두 통과.
  - `src/components/hr/__tests__/hrLeave.ui.test.tsx`: 기존 전이 시험 포함 통과.
  - `src/components/approval/__tests__/approvalLeavePg.ui.test.tsx`: `mode:none` 단언 포함 통과.
- **§2**: `src/components/hr/HrLeaveFormModal.tsx` — 본인 신청 단일 모달로 재작성, `line-guard` 200줄 이하(176줄) 충족.
- **§3**: `src/components/approval/ApprovalFormModal.tsx` — `mode="submit"` 제거.

## §4 verify 실행 결과 (exit code 0)
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1469 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 77개 (기준선: 129개)
[Direct-Fetch Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 77 < 기준선 129
[kst-guard] 실측치: A(toLocale)=70, B(+9h)=1, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)
[Test Collection] PASS: 미수집 4개(기준선 4개)

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
