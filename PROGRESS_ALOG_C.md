# PROGRESS_ALOG_C

## 1. 지점별 추가 줄 위치

### 화면 조회 (VIEW) 6곳
1. `src/hooks/useStaffManagement.ts`: L104 (`setStaff(usersData)` 직후 `hr.staff`)
2. `src/hooks/hr/useHrDashboardLoader.ts`: L175 (`setPayday` 직후 `hr.dashboard`)
3. `src/hooks/paystub/usePayStubAttendance.ts`: L142 (`setAttStats` 직후 `hr.paystub`)
4. `src/hooks/useRecruitingAts.ts`: L87 (`setCandidates(cands)` 직후 `hr.recruiting`)
5. `src/components/settings/marketing-consent/useMarketingConsentList.ts`: L45 (`setUsers(list)` 직후 `settings.marketing-consent`)
6. `src/hooks/ai-context/domainContextFetchers.ts`: L60 (`fetchHrContext` 내부 `ai.hr-context`)

### 다운로드 (DOWNLOAD) 7곳
1. `src/components/staff/exportStaffExcel.ts`: L7 (`exportStaffToExcel` 엑셀 생성 직전 `dl.staff`)
2. `src/components/hr/payStubExcelExport.ts`: L33 (`exportPayStubToExcel` 엑셀 생성 직전 `dl.paystub`)
3. `src/hooks/hr/usePayrollLedgerDownload.ts`: L120 (`handleDownloadPayrollLedger` 엑셀 생성 직전 `dl.payroll-ledger`)
4. `src/hooks/hr/useWithholdingExport.ts`: L132 (`exportWithholdingExcel` 엑셀 생성 직전 `dl.withholding`)
5. `src/hooks/ai-search/downloadHr.ts`:
   - L34 (`exportPayrollsData` 엑셀 생성 직전 `dl.ai-payroll`)
   - L100 (`exportAttendanceData` 엑셀 생성 직전 `dl.ai-attendance`)
   - L158 (`exportLeavesData` 엑셀 생성 직전 `dl.ai-leave`)
6. `src/components/settings/marketing-consent/useMarketingConsentList.ts`: L99 (`handleExportExcel` 엑셀 생성 직전 `dl.marketing-consent`)
7. `src/lib/hr/staffInvites/inviteExcel.ts`:
   - L158 (`downloadInviteResult` 워크북 다운로드 직전 `dl.invite-codes`)
   - L172 (`downloadInviteErrors` 워크북 다운로드 직전 `dl.invite-errors`)
   - (:139 `downloadInviteTemplate` 빈 양식은 신호 대상 제외 유지)

---

## 2. async로 바꾼 함수와 호출부 확인 결과

1. `exportStaffToExcel` (`src/components/staff/exportStaffExcel.ts`):
   - 동기 함수에서 `async exportStaffToExcel`로 변경
   - 호출부: `src/components/StaffManagement.tsx:111` `onClick={() => exportStaffToExcel(staff, false)}`
   - 확인 결과: 이벤트 핸들러 인라인 콜백에서 호출되므로 반환값 사용 없음. 호출부 코드 수정 없이 정상 동작.
2. `handleExportExcel` (`src/components/settings/marketing-consent/useMarketingConsentList.ts`):
   - 동기 함수에서 `async handleExportExcel`로 변경
   - 호출부: `MarketingConsentCenter.tsx`의 엑셀 다운로드 버튼 `onClick={handleExportExcel}`
   - 확인 결과: React onClick 이벤트 핸들러 규격과 완전 호환되어 호출부 수정 없이 정상 동작.

---

## 3. verify 끝 10줄

```
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 6588
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] All i18n checks passed cleanly!
Exit code: 0
```
