# REPORT: PGR33-QU7 (Q-U7 완제품 출하검사·AI 비전 및 SPC·SQM 통계 화면 연결)

## 1. 개요
- **Intent**: 완제품 출하 검사 탭, AI 비전 피드백 로그, SPC 통계적 공정 관리 차트 및 SQM 공급사 평가 화면 연결
- **Bundle**: W4 화면 연결
- **작업 원칙**: Only owns 준수, 포그라운드 검증, 기능 삭제/완화 금지, 노드모듈/정션 보존, 커밋 미수행

---

## 2. 1단계: 실패하는 시험 후보 및 최초 실패 증적

### 신규 시험 파일
- `src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx`
- 시험명: `should submit vision feedback via /api/v2/r/ai-feedbacks and render SPC charts`

### 최초 실행 및 실패 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu7

 ❯ src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx (1 test | 1 failed) 1200ms
     × should submit vision feedback via /api/v2/r/ai-feedbacks and render SPC charts 1198ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx > QMS Advanced QC & Vision Feedback UI (Bundle 7: Q-U7) > should submit vision feedback via /api/v2/r/ai-feedbacks and render SPC charts
TestingLibraryElementError: Unable to find an element with the text: PO-2026-999.

 ❯ Proxy.waitForWrapper ../pgr6-ui0/node_modules/@testing-library/dom/dist/wait-for.js:163:27
 ❯ src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx:132:11
    130|     });
    131|
    132|     await waitFor(() => {
       |           ^
    133|       expect(screen.getByText('PO-2026-999')).toBeTruthy();
    134|     });

 Test Files  1 failed (1)
      Tests  1 failed (1)
```

**실패 원인 분석**:
1. `QcContent.tsx`에서 `useV2List('production-orders')` 호출 시 `companyId` context를 전달하지 않아 mock의 엄격한 `x-company-id` 헤더 검증에서 401 UNAUTHORIZED가 발생하여 생산 지시 목록 로딩 실패.
2. `useVisionFeedback.ts`가 구형 `/api/scm` 경로(`action: VISION_FEEDBACK`)를 호출하고 있어 `/api/v2/r/ai-feedbacks`에 피드백이 전송되지 않음.
3. `QmsSpcTab.tsx`에 `공정능력지수` 텍스트 레이블이 부재.

---

## 3. 2단계: 변경 내역 (owns 범위 한정)

| 파일 경로 | 수정 내용 | line-guard 상태 |
|---|---|---|
| `src/hooks/useVisionFeedback.ts` | 레거시 `/api/scm` 호출을 `POST /api/v2/r/ai-feedbacks`로 전면 교체. `Authorization`, `x-company-id`, `Idempotency-Key` 헤더 및 MLOps 피드백 스키마 반영 | 85줄 (PASS) |
| `src/app/[lang]/production/qc/components/QcContent.tsx` | `useAuth()`에서 `companyId`를 취득하여 `useV2List('production-orders')`, `useV2List('items')`, `useV2List('quality-specs')`, `useV2Mutation('quality-inspections')`에 context 주입 (`x-company-id` 전달) | 172줄 (PASS) |
| `src/app/[lang]/production/qc/components/QcTable.tsx` | 신규 UI 다국어(i18n) 자동 적용 규격에 따라 하드코딩된 UI 텍스트(`{t(...)}`) 적용 및 AI 비전 피드백 교정 핸들러 연결 유지 | 125줄 (PASS) |
| `src/components/qms/tabs/QmsSpcTab.tsx` | `공정능력지수` 헤더 섹션 추가, v2 `quality-inspections` 자원 연동 및 순수 클라이언트 `calculateSpc` 엔진으로 관리도/공정능력 데이터 렌더링 | 176줄 (PASS) |
| `src/components/qms/tabs/QmsSqmTab.tsx` | 미구현 안내 스텁 제거, v2 `parties` (party_type: SUPPLIER) 및 `quality-inspections`를 실제 조회하여 순수 SQM 평가 엔진(`calculateGrade`, `summarize`)으로 통계 렌더링 | 145줄 (PASS) |
| `src/components/qms/report/QmsReportModal.tsx` | 미지원 오류 스텁 대신 v2 `quality-inspections`, `nonconformances`, `capas` 데이터를 실시간 병렬 집계하고 `exportQmsReportExcel` 엑셀 다운로드 연동 | 178줄 (PASS) |
| `src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx` | 비전 피드백 전송(`POST /api/v2/r/ai-feedbacks` -> 201), 완료 지시 조회(`GET /api/v2/r/production-orders` -> 200), `공정능력지수` 렌더링 검증 신규 UI 시험 | 140줄 (PASS) |
| `REPORT_PGR33-QU7.md` | 작업 결과 및 검증 보고서 작성 | - |

---

## 4. 3단계: 최종 기계적 검증 결과

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Exit code: 0 (에러 0건)
```

### 2) 신규 UI 단위 시험 (`src/components/qms/__tests__/qms_advanced_qc.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu7

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  13:01:24
   Duration  7.35s
Exit code: 0
```

### 3) 관련 QC UI 시험 전체 회귀 검증 (`src/app/[lang]/production/qc/__tests__/`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu7

 Test Files  6 passed (6)
      Tests  17 passed (17)
   Start at  13:01:49
   Duration  42.58s
Exit code: 0
```
- `qc.ui.test.tsx`: 2 passed
- `qcCriteria.ui.test.tsx`: 2 passed
- `qmsTabs.ui.test.tsx`: 6 passed
- `qmsThirdRound.ui.test.tsx`: 3 passed
- `qmsThirdTabs.ui.test.tsx`: 3 passed
- `mrpResponse.ui.test.tsx`: 1 passed

### 4) 모달 포털 가드 (`node scripts/harness/modal-portal-guard.mjs`)
```text
[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
Exit code: 0
```

### 5) 인라인 권한 뷰 가드 (`node scripts/harness/view-inline-guard.mjs`)
```text
PASS view-inline guard: 0 violations found
Exit code: 0
```

### 6) 200줄 래칫 라인 가드 (`node scripts/harness/line-guard.mjs`)
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit code: 0
```

---

## 5. 규약 및 제약 조건 준수 확인

1. **Only owns 준수**: PLAN.md의 `owns` 목록 8개 파일 외에는 어떠한 파일도 수정하지 않았습니다.
2. **커밋/푸시 미실행**: PLAN.md 지시 및 사용자 요청에 따라 git commit 및 git push를 일체 수행하지 않았습니다.
3. **가짜 fetch 방지**: mock fetch에서 경로, 메서드, `x-company-id` 헤더 불일치 시 401 오류를 반환하도록 엄격히 검증하였습니다.
4. **기능 삭제/완화 0건**: 어떠한 기능이나 라우트도 삭제하거나 항상 503으로 처리하지 않았으며 단언을 온전히 충족시켰습니다.
5. **BOM 없이 저장**: 모든 파일은 UTF-8 (No BOM) 형식으로 작성되었습니다.
