# REPORT — QBR1 품질 보고서 지점 합산 및 지점 기록

## 1. 개요 및 의사결정 요약
- **목적**: 품질 보고서에 "전 지점 합산" 표시 지원, 본사(전사 사용자)의 지점 선택 다중 합산 및 지점 미기록 이전 데이터 분리 카운트, 향후 품질 데이터(검사, NCR, CAPA) 생성 시 지점(`branch_uid`) 스탬프 기록.
- **수정 파일 (`owns` 대조)**:
  - `src/app/api/qms/inspections/route.ts` (검사 생성 시 지점 기록)
  - `src/app/api/qms/ncrs/route.parts.ts` (NCR 레코드 빌더에 `branchUid` 추가)
  - `src/app/api/qms/ncrs/route.ts` (NCR 생성 시 지점 기록)
  - `src/app/api/qms/capas/route.ts` (CAPA 생성 시 지점 기록)
  - `src/app/api/qms/ncrs/[id]/escalate-capa/route.ts` (NCR 승격 시 source NCR 지점 상속)
  - `src/app/api/qms/branchStamp.test.ts` (신규: 생성 경로별 지점 스탬프 검증)
  - `src/lib/qms/qmsReportBranch.ts` (신규: 순수 `filterReportDocs` 유틸)
  - `src/lib/qms/qmsReportBranch.test.ts` (신규: `filterReportDocs` 단위 테스트)
  - `src/app/api/qms/report/route.ts` (지점 스코핑 및 미기록 데이터 카운트)
  - `src/app/api/qms/report/route.branches.test.ts` (신규: 보고서 지점 필터 라우트 테스트)
  - `src/components/qms/report/useQmsReportDownload.ts` (다운로드 훅 `branches` 쿼리 파라미터 전달)
  - `src/components/qms/report/QmsReportModal.tsx` (`BranchMultiSelect` 및 범위/미기록 표시 문구)
  - `src/locales/ko.json`, `en.json`, `ja.json`, `zh.json` (다국어 키 3종 추가)
  - `REPORT_QBR1.md`

## 2. 항목별 구현 결과
1. **지점 기록 (`branch_uid` 스탬프)**:
   - 검사 결과(`qms_inspection_results`): `docBranchUid({ actor: authResult.userData })` 적용 (일반/레거시 레코드 모두).
   - NCR(`qms_ncrs`): `buildNcrRecord`에 `branchUid` 전달 및 저장.
   - CAPA(`qms_capas`): `docBranchUid({ actor: authResult.userData })` 적용.
   - NCR 승격 CAPA: `docBranchUid({ actor: authResult.userData, source: ncrData })`로 원본 NCR의 지점 우선 상속.
   - `branchStamp.test.ts` 4개 테스트 모두 PASS.
2. **순수 유틸 `qmsReportBranch.ts`**:
   - `filterReportDocs(docs, scope)`: `scope === 'ALL'` 시 전부 유지 및 `unrecorded: 0`, 특정 지점 배열 시 일치 항목만 유지하고 지점 없는 문서는 `unrecorded`로 집계.
   - `qmsReportBranch.test.ts` 단위 테스트 5개 모두 PASS.
3. **보고서 API (`/api/qms/report`)**:
   - 전사 사용자(`scope === 'ALL'`)일 때 `branches` 파라미터 파싱 후 `filterReportDocs` 적용.
   - 지점 사용자의 경우 기존 동작 유지 (필터링 미적용).
   - 응답에 `branch_scope` 및 `unrecorded: { inspections, ncrs, capas }` 포함.
   - `route.branches.test.ts` 3개 시나리오 모두 PASS.
4. **모달 화면 및 훅 (`QmsReportModal.tsx`, `useQmsReportDownload.ts`)**:
   - 상단 `<BranchMultiSelect>` 연동 (전사 사용자에게 노출).
   - 범위 표시 문구: 선택 없음 시 `t('qms.report.allBranches')` ("전 지점 합산"), 선택 시 `t('qms.report.selectedBranches')` ("선택 지점 {n}곳 합산").
   - 미기록 항목 카운트가 0보다 클 때 `t('qms.report.unrecorded')` ("지점 미기록 이전 기록 {n}건 제외") 표시.
   - `QmsReportModal.tsx` 186줄로 200줄 이하 엄격 준수.
5. **다국어 (ko, en, ja, zh)**:
   - `qms.report.allBranches`, `qms.report.selectedBranches`, `qms.report.unrecorded` 키 4개 언어 등록 완료.
   - `check-i18n` 검사 0 결함 통과.

## 3. Verify 실행 결과 (Exit Code: 0)
```
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 923 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
Test Files  51 passed (51)
Tests  334 passed (334)
Duration  5.15s
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (74) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
