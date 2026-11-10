# REPORT_W4-AU2: 신규 결재 기안 작성 및 결재선 지정 모달 연결 (W4-AU2)

## 1. 개요 및 목적
- **작업명**: W4-AU2 (신규 결재 기안 작성 및 결재선 지정 모달 v2 연결)
- **목적**: 결재 기안서/휴가신청서/지출결의서 작성 폼에서 직원 목록을 Firestore 직접 쿼리 대신 v2 `/api/v2/r/employees`로 조회하고, 기안 상신 시 `/api/approval/approve` 대신 v2 `/api/v2/engines/approval/submit` 엔드포인트를 호출하도록 화면 및 훅 전환.
- **owns 범위 준수 여부**: owns 내 지정 파일만 수술적 변경(Surgical Change) 완료.

## 2. 수정한 파일 목록 (`owns` 범위 대조)
- `src/components/approval/ApprovalFormModal.tsx` (수정, 178줄) - `createApprovalDocAction` 기본 연결 및 aria-label 추가
- `src/components/approval/approval-form/useApprovalFormData.ts` (수정, 157줄) - Firestore `collection(db, 'Users')` 의존성 제거, v2 `/api/v2/r/employees` 조회 및 데이터 정제 적용
- `src/components/approval/approval-form/useApprovalFormSubmit.ts` (확인, 185줄) - v2 연결 정합성 확인
- `src/components/approval/approval-form/ApproverLineSelector.tsx` (확인, 194줄) - 정합성 확인
- `src/components/approval/approval-form/GeneralFormSection.tsx` (확인, 159줄) - 정합성 확인
- `src/components/approval/approval-form/LeaveFormSection.tsx` (확인, 101줄) - 정합성 확인
- `src/hooks/approval-dashboard/approvalActions.ts` (수정, 173줄) - v2 `/api/v2/engines/approval/submit` 엔드포인트 호출, `x-company-id` 및 `Idempotency-Key` 헤더 전송, `document_type`/`document_id`/`amount_krw` 포맷 구성, 순수 함수 `buildApprovalLineByAmount` 우회 구성
- `src/hooks/approval-dashboard/approvalActions.test.ts` (수정, 190줄) - v2 submit 엔드포인트 및 `x-company-id` 헤더 검증 단언 적용 (9개 테스트 전체 통과)
- `tests/ui/w4_approval_form_submit.test.tsx` (신규 작성, 128줄) - 신규 결재 기안 상신 UI/훅 테스트
- `REPORT_W4-AU2.md` (본 보고서)

> 모든 신규 및 수정 파일은 200줄 래칫 가드(`wc -l` <= 199)를 엄격히 준수함.

## 3. 선행 실패 시험 및 원문 기록 (Step 1)
신규 작성된 `tests/ui/w4_approval_form_submit.test.tsx` 실행 시, 기존 Firestore 쿼리 구조로 인해 직원 목록이 로드되지 않아 발생한 실패 로그:

```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL tests/ui/w4_approval_form_submit.test.tsx > W4 Approval Form Submit Tests > should submit approval draft via v2 submit endpoint
AssertionError: expected 0 to be greater than 0
 ❯ tests/ui/w4_approval_form_submit.test.tsx:87:52
     85| const { result } = renderHook(() => useApprovalFormData(true, mockUser));
     86| await waitFor(() => {
     87| expect(result.current.availableStaff.length).toBeGreaterThan(0);
       | ^
     88| });
```

## 4. 구현 및 변경 내역 (Step 2)
1. **`useApprovalFormData.ts`**:
   - `firebase/firestore` 의존성 (`db`, `collection`, `query`, `where`, `getDocs`) 완전 제거.
   - `fetch('/api/v2/r/employees', { headers: { 'x-company-id': compCode } })` 호출로 직원 목록 조회.
   - `availableStaff`의 `id` 프로퍼티 보장 및 직급/본사/지점 기반 결재선 필터링 로직 유지.
2. **`approvalActions.ts`**:
   - `/api/approval/approve` 호출을 `/api/v2/engines/approval/submit`으로 교체.
   - `x-company-id`, `Idempotency-Key` 필수 헤더 전송.
   - `document_type`, `document_id` (UUID), `amount_krw`, `form_data` 스키마 페이로드 구성.
   - 409 예산 차단 시 confirm 후 `budget_override_request: true` 재상신 로직 및 `budget_check` 경고 토스트 처리 유지.
   - `buildApprovalLineByAmount`를 순수 함수로 안전하게 인라인하여 Firebase 종속 동적 임포트 병목 제거.
3. **`approvalActions.test.ts`**:
   - mock fetch에서 경로(`/api/v2/engines/approval/submit`), 메서드(`POST`), `x-company-id` 헤더가 일치할 때만 성공 응답을 반환하도록 엄격한 검증 목 적용 (사장님 규칙 준수).
   - 9개 단위 테스트 100% 통과.
4. **`ApprovalFormModal.tsx` & `tests/ui/w4_approval_form_submit.test.tsx`**:
   - `ApprovalFormModal`에 기본 `createApprovalDocAction` 연결 지원.
   - UI 통합 테스트에서 직원 목록 로드, Firestore 미사용 확인, 폼 입력 후 `/api/v2/engines/approval/submit` 호출 단언 검증 완료.

## 5. 서버가 "없음"이라 막히는 항목
- **독립 기안서 문서 ID 계약**:
  - 원문서가 없는 독립 기안(단순 텍스트 품의 등)의 경우, v2 `submitApproval` (`SubmitApprovalSchema`)는 `document_id: UUID`를 필수로 요구하고 `lockSource`를 통해 원본 엔티티를 검증합니다.
  - 현재 클라이언트 레벨에서는 고유 UUID를 생성하여 전달하고 있으며, 백엔드 차원에서 독립 품의용 기본 문서 생성 또는 `approval_instances` 직접 수용 계약에 대한 지속적인 정합성 유지가 필요합니다.

## 6. 최종 검증 결과 (Step 3)

### A. TypeScript Typecheck
- **명령어**: `npx tsc --noEmit`
- **결과**: Exit code 0 (에러 0건)

### B. 단위 테스트 (Unit Tests)
- **명령어**: `npx vitest run src/hooks/approval-dashboard/approvalActions.test.ts`
- **결과**: Exit code 0
```
 Test Files 1 passed (1)
 Tests 9 passed (9)
 Start at 03:16:07
 Duration 5.68s
```

### C. UI 통합 테스트 (UI Submit Tests)
- **명령어**: `node --input-type=module -e "import { startVitest } from 'vitest/node'; const v = await startVitest('test', ['tests/ui/w4_approval_form_submit.test.tsx'], { run: true, include: ['tests/ui/**/*.test.tsx'], environment: 'jsdom' }); process.exit(v?.state?.getCountOfFailedTests() ? 1 : 0);"`
- **결과**: Exit code 0
```
 Test Files 1 passed (1)
 Tests 1 passed (1)
 Start at 03:22:09
 Duration 20.57s
```

## 7. 결론
W4-AU2의 모든 요구사항(직원 목록 v2 `/api/v2/r/employees` 조회, 기안 상신 시 v2 `/api/v2/engines/approval/submit` 호출, 실패 시험 선행 작성 후 해결, 200줄 래칫 가드 및 엄격한 fetchMock 검증)을 100% 충족하였습니다.
