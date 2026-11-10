# REPORT: PGR30-AU5 — 결재 양식 템플릿 관리 및 결재선 편집 v2 연결

## 1. 개요 및 계약 정보
- **Intent**: PGR30-AU5 — 결재 양식 관리 화면에서 Firestore 실시간 리스너 대신 v2 `/api/v2/r/approval-definitions`를 조회하고, 양식 등록 및 결재선 버저닝 생성을 v2 자원으로 처리
- **Risk**: medium
- **Bundle**: W4 화면 연결 — A-U5 결재 양식 템플릿 관리 및 결재선 편집 연결
- **Owns 대상**:
  - `src/components/approval/ApprovalFormManage.tsx`
  - `src/components/approval/form-manage/ApprovalFormCard.tsx`
  - `src/components/approval/form-manage/ApprovalFormCreateModal.tsx`
  - `src/components/approval/form-manage/ApprovalFormEditLineModal.tsx`
  - `src/components/approval/form-manage/ApprovalFormPreviewModal.tsx`
  - `src/app/api/approval/forms/route.test.ts`
  - `tests/ui/w4_approval_form_manage.test.tsx`
  - `REPORT_PGR30-AU5.md`

---

## 2. 1단계: 실패하는 시험 선행 작성 및 실패 확인 (원문)

신규 시험 `tests/ui/w4_approval_form_manage.test.tsx` 작성 후 초기 실행 시 실패 확인.

### 실패 실행 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr30-au5

 ❯ tests/ui/w4_approval_form_manage.test.tsx (1 test | 1 failed) 1050ms
     × should fetch approval definitions from v2 r/approval-definitions 1049ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/ui/w4_approval_form_manage.test.tsx > ApprovalFormManage (v2) > should fetch approval definitions from v2 r/approval-definitions
AssertionError: expected "vi.fn()" to be called with arguments: [ …(2) ]

Number of calls: 0

 ❯ tests/ui/w4_approval_form_manage.test.tsx:97:25
     95|
     96|     await waitFor(() => {
     97|       expect(fetchMock).toHaveBeenCalledWith(
       |                         ^
     98|         '/api/v2/r/approval-definitions',
     99|         expect.anything()

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  10:30:40
   Duration  2.44s
```

---

## 3. 2단계: v2 자원 연동 및 구현 사항

1. **`ApprovalFormManage.tsx`**:
   - Firestore `onSnapshot` 구독 제거 -> v2 자원 조회 `GET /api/v2/r/approval-definitions` (`x-company-id` 헤더 필수 포함)
   - 옛 API `POST /api/approval/forms` (`DELETE`) 제거 -> v2 엔드포인트 `POST /api/v2/r/approval-definitions/[id]/cancel` 로 변경
   - 양식 생성/편집 모달에 `onSuccess={fetchForms}` 콜백 연결하여 데이터 변경 즉시 재조회

2. **`ApprovalFormCreateModal.tsx`**:
   - 옛 API `POST /api/approval/forms` (`CREATE`) 제거 -> v2 `POST /api/v2/r/approval-definitions` 호출
   - 양식 단계(steps) 등록: 단순 직급 문자열(예: `과장 -> 부장 -> 대표`)을 v2 구조화된 `approver_rule: { type: 'ROLE', role_code: rank }` 객체로 매핑하는 클라이언트 어댑터 구현 후 `POST /api/v2/r/approval-definition-steps` 호출

3. **`ApprovalFormEditLineModal.tsx`**:
   - 옛 API `POST /api/approval/forms` (`UPDATE`) 제거 -> 진행 중 문서 보호 원칙(불변성/버저닝)에 따라 새 `version_no: ((form.version_no || 1) + 1)`로 `POST /api/v2/r/approval-definitions` 생성
   - 갱신된 정의 ID에 맞추어 `POST /api/v2/r/approval-definition-steps` 순차 생성

4. **가짜 fetch 방지 준수**:
   - 테스트 mock fetch에서 `x-company-id` 누락 시 `400 COMPANY_HEADER_REQUIRED`를 반환하도록 엄격히 검증

---

## 4. 3단계: 최종 검증 결과 (포그라운드 실행 로그 원문)

### 4-1. 신규 UI 단위 테스트 (`tests/ui/w4_approval_form_manage.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr30-au5

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  10:34:14
   Duration  1.98s (transform 144ms, setup 0ms, import 444ms, tests 337ms, environment 928ms)
```

### 4-2. API 라우트 테스트 (`src/app/api/approval/forms/route.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr30-au5

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  10:34:22
   Duration  1.26s (transform 67ms, setup 0ms, import 964ms, tests 20ms, environment 0ms)
```

### 4-3. TypeScript 타입 체크 (`npx tsc --noEmit`)
```text
Exit code: 0 (전체 프로젝트 타입 검사 통과, 오류 없음)
```

### 4-4. 하네스 가드 검증
- **Modal Portal Guard**:
  ```text
  [Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- **View Inline Guard**:
  ```text
  PASS view-inline guard: 0 violations found
  ```
- **Line Count (수정 파일 전수 200줄 미만 검증)**:
  - `src/components/approval/ApprovalFormManage.tsx`: 156줄
  - `src/components/approval/form-manage/ApprovalFormCard.tsx`: 82줄
  - `src/components/approval/form-manage/ApprovalFormCreateModal.tsx`: 178줄
  - `src/components/approval/form-manage/ApprovalFormEditLineModal.tsx`: 140줄
  - `src/components/approval/form-manage/ApprovalFormPreviewModal.tsx`: 67줄
  - `src/app/api/approval/forms/route.test.ts`: 127줄
  - `tests/ui/w4_approval_form_manage.test.tsx`: 168줄

---

## 5. owns 경계 준수 확인
- owns 목록 외 파일 수정 없음.
- git commit 및 push 미실행 (지침 준수).
