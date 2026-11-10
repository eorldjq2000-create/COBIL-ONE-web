# REPORT — PGR35-OLDT3

## 1. 사전 실패 원문 (수정 전)
```
 FAIL  src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx > QMS 3차 보완 규격 UI 검증 (탭·모달) > QmsInspectionEntryModal: lot_size 누락 시 qms-lot-size-missing 및 제출 비활성 (C)
Error: Test timed out in 5000ms.
If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".
 ❯ src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx:115:3
```
- **원인 분석**:
  - `src/components/qms/modals/QmsInspectionEntryModal.tsx:45-65`의 `useEffect` 의존성 배열에 `appUser`(객체 참조)와 `t`(렌더마다 재생성되는 함수 참조)가 포함되어 있어, 상태 변경 및 리렌더링마다 `useEffect`가 반복 트리거됨.
  - 효과 진입 시 `setCompletedResult(null)` 및 `setSpecLoading(true)`가 반복 호출되면서 완료 결과 및 모달 상태가 초기화되고 비동기 조회가 무한 루프되어 5000ms 타임아웃 발생.

---

## 2. 수술적 수정 내역 (Surgical Fix)
- **파일**: `src/components/qms/modals/QmsInspectionEntryModal.tsx`
- **적용 내용**:
  1. `useRef` 임포트 추가 (`import React, { useState, useEffect, useRef } from "react";`)
  2. `const tRef = useRef(t); tRef.current = t;` 추가하여 `t` 참조 변경 시 불필요한 effect 트리거 차단.
  3. `const companyId = appUser?.company_code || (appUser as any)?.companyId;` 계산을 `useEffect` 밖(컴포넌트 본문)으로 이동.
  4. `useEffect` 내부 번역 호출 2곳을 `tRef.current(...)`로 대체.
  5. 의존성 배열을 `[isOpen, itemKey, companyId, inspection?.quality_spec_id]`로 정밀 축소 (`appUser` 객체 참조 및 `t` 함수 제거).
  6. 모달을 열거나 대상 품목/기준서 ID/회사가 변경될 때만 기준서 조회가 실행되도록 안정화.

---

## 3. 동일 파일 내 타 훅(useEffect/useCallback) 점검
- `src/components/qms/modals/QmsInspectionEntryModal.tsx:70-72`:
  ```tsx
  useEffect(() => {
    if (spec) initSamples();
  }, [spec, initSamples]);
  ```
  - `spec`과 `initSamples`만 의존성으로 가지며, `appUser` 및 `t` 의존성 없음.
- 파일 내 다른 `useEffect` 및 `useCallback` 존재하지 않음 (전수 점검 완료).

---

## 4. 검증 결과 (Exit Code 0)

### 4-1. TypeScript 타입 검사 (`npx tsc --noEmit`)
```
Command exited with code 0.
```

### 4-2. 관련 단위/화면 테스트
`npx vitest run -c vitest.ui.config.mts src/components/qms src/app/[lang]/production/qc`
```
 Test Files  9 passed (9)
      Tests  28 passed (28)
   Start at  19:22:16
   Duration  12.13s
Command exited with code 0.
```

### 4-3. 하네스 가드 검증
`node scripts/harness/modal-portal-guard.mjs; node scripts/harness/view-inline-guard.mjs`
```
[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
Command exited with code 0.
```

### 4-4. 코드 라인 수 검증 (200줄 래칫)
- `src/components/qms/modals/QmsInspectionEntryModal.tsx`: **197줄** (상한 199줄 이하 충족)

### 4-5. `git diff --stat` (owns 범위 준수 확인)
```
 src/components/qms/modals/QmsInspectionEntryModal.tsx | 12 +++++++-----
 1 file changed, 7 insertions(+), 5 deletions(-)
```
- 시험 파일 수정 없음: 0 lines
- owns 외 파일 수정 없음: 0 files
