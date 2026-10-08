# REPORT — QREP1 품질 보고서 및 엑셀 다운로드

## 1. 판정·단계 상수 근거 (코드 기준)

### 1-1. 검사 판정 (Inspection Judgment)
- **상수 목록**:
  - `QMS_PASS_JUDGMENTS = ['PASS', 'CONDITIONAL_PASS']`
  - `QMS_FAIL_JUDGMENTS = ['FAIL']`
- **합격 판정 기준**: `effective_judgment ?? judgment` 가 `'PASS'` 또는 `'CONDITIONAL_PASS'` (특채 승인)
- **근거 (파일:줄)**:
  - `src/app/api/qms/inspections/[id]/execute/route.ts:134-135`: 검사 실행 시 `judgment`, `effective_judgment` 필드 저장
  - `src/lib/qms/judgeBySpec.ts:184-186`: 규격 자동 판정 결과 `judgment: 'PASS' | 'FAIL'`, `effective_judgment: judgment`
  - `src/app/api/qms/inspections/[id]/concession/route.ts:127-128`: 특채(Concession) 승인 시 `status: 'CONDITIONAL_PASS'`, `effective_judgment: 'CONDITIONAL_PASS'`로 갱신
  - `src/components/qms/components/QmsStatsCards.tsx:21`: 합격 집계 로직 `(i) => i.judgment === "PASS" || i.effective_judgment === "CONDITIONAL_PASS"`
  - `src/lib/qms/supplierQualityEngine.ts:91, 133`: 공급사 품질 평가 시 `data.judgment === 'PASS' || data.effective_judgment === 'CONDITIONAL_PASS'`
  - `src/app/api/qms/coa/route.ts:36`: CoA 발행 시 `finalJudgment = inspData.effective_judgment ?? inspData.judgment`

### 1-2. NCR 단계 및 미종결 (NCR Stages & Open)
- **상수**:
  - `NCR_CLOSED_STAGE = 'CLOSED'`
  - 주요 단계: `UNDER_REVIEW`, `DISPOSITION_IN_PROGRESS`, `CLOSED`, `CAPA_ESCALATED`
- **미종결 기준**: `stage !== 'CLOSED'` (CLOSED가 아닌 모든 단계)
- **근거 (파일:줄)**:
  - `src/app/api/qms/ncrs/route.parts.ts:20`: NCR 생성 시 초기 단계 `stage: 'UNDER_REVIEW'`
  - `src/app/api/qms/ncrs/route.ts:83, 160`: 처분 처리 시 전량 완료되면 `stage: 'CLOSED'`, 잔여 수량 있으면 `stage: 'DISPOSITION_IN_PROGRESS'`
  - `src/app/api/qms/ncrs/[id]/escalate-capa/route.ts:90`: CAPA 이관 시 `stage: 'CAPA_ESCALATED'`
  - `src/components/qms/components/QmsStatsCards.tsx:25`: 미결 NCR 집계 `ncrs.filter((n) => n.status !== "CLOSED").length`

### 1-3. CAPA 단계 및 미종결 (CAPA Stages & Open)
- **상수**:
  - `CAPA_CLOSED_STAGE = 'CLOSED'`
  - 전체 단계: `DRAFT`, `ISSUED`, `ROOT_CAUSE_ANALYSIS`, `ACTION_PLANNING`, `IMPLEMENTING`, `VERIFYING`, `CLOSED`, `REOPENED`, `CANCELLED`
- **미종결 기준**: `!(stage === 'CLOSED' && Boolean(effectiveness_verified))` (종결 및 효과성 검증 완료가 모두 충족되지 않은 건)
- **근거 (파일:줄)**:
  - `src/components/qms/tabs/qmsCapa.logic.ts:3-13`: `STAGE_ORDER` 정의 및 최종 종결 단계 `CLOSED`
  - `src/app/api/qms/capas/route.ts:109-110, 216-222`: 신규 발행 시 `stage: 'ISSUED'`, `effectiveness_verified: false` 저장 및 전이 업데이트

## 2. 지점 격리(ISOLATED_COLLECTIONS) 확인 결과
- `src/lib/branch/docBranch.ts:17-44` 의 `ISOLATED_COLLECTIONS` 확인:
  - `qms_inspection_results`, `qms_ncrs`, `qms_capas` 3개 품질 컬렉션 모두 `ISOLATED_COLLECTIONS`에 등록되어 있지 않음.
  - `isIsolatedCollection('qms_inspection_results') === false`
  - `isIsolatedCollection('qms_ncrs') === false`
  - `isIsolatedCollection('qms_capas') === false`
- 따라서 본 API(`GET /api/qms/report`)는 품질 컬렉션에 대한 지점(branch_uid) 격리 필터를 적용하지 않음.

## 3. 작업 파일 목록 (owns 대조)
- `src/lib/qms/qmsReport.ts` (신규, 144줄, 순수 집계/날짜 검증 엔진)
- `src/lib/qms/qmsReport.test.ts` (신규, 181줄, 11개 단위 테스트 전체 통과)
- `src/app/api/qms/report/route.ts` (신규, 84줄, KST ISO 범위 조회 + 2001건 truncated + apiError)
- `src/app/api/qms/report/route.test.ts` (신규, 165줄, 5개 라우트 테스트 전체 통과)
- `src/components/qms/report/qmsReportExcel.ts` (신규, 62줄, 5개 시트 엑셀 생성 및 다운로드)
- `src/components/qms/report/useQmsReportDownload.ts` (신규, 45줄, 다운로드 상태 훅)
- `src/components/qms/report/QmsReportModal.tsx` (신규, 147줄, 기간 선택 프리셋 + 요약 + 엑셀 내보내기)
- `src/components/qms/components/QmsHeaderActions.tsx` (수정, 146줄, canViewProduction 권한 기반 보고서 버튼 및 모달 렌더)
- `src/locales/ko.json` (수정, 신규 12개 i18n 키 반영)
- `src/locales/en.json` (수정, 신규 12개 i18n 키 반영)
- `src/locales/ja.json` (수정, 신규 12개 i18n 키 반영)
- `src/locales/zh.json` (수정, 신규 12개 i18n 키 반영)
- `REPORT_QREP1.md` (신규)
- **전체 파일 200줄 이하 엄격 준수**

## 4. verify 실행 결과 (끝 10줄)

```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (648) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
