# HI5 — 4대보험 화면(기존 계산기 유지 + 탭 추가) 완료 보고서

## 1. 작업 번호별 대비 표

| 작업 항목 | 계약 명세 요구사항 | 구현 결과 | 상태 |
|---|---|---|---|
| ① 탭 구성 | 계산기(기존) / 직원별 상태 / 신고 초안(취득·상실 구분, 보수월액·상실일 수정, 다운로드·인쇄) / 월별 장부(월 선택, 불일치 경고 배지) | `InsuranceTabs.tsx`, `StatusTable.tsx`, `EventsTable.tsx`, `LedgerTable.tsx`, `HrInsurancesContent.tsx` 구현 | 완료 |
| ② 화면 로직 순수 함수화 | 정렬·필터·표시 문자열·경고 배지 결정 순수 함수 | `insuranceView.logic.ts`에 `determineBanner`, `formatMonthlyIncome`, `formatEmployeeName`, `getInsuranceStatusBadge`, `getEventTypeBadge`, `getFilingStateBadge`, `getLedgerMismatchBadges`, `validateLedgerMonth`, `computeLedgerSummary`, `canAccessInsuranceTab`, `getVisibleInsuranceTabs` 구현 | 완료 |
| ③ 미검증 배너 및 주민번호 안내 | `layoutVerified:false` 배너 및 주민등록번호 미보관 안내 문구 노출 | `EventsTable.tsx` 상단에 `※ 세무사 검증 전 참고용 — 신고에 사용 금지 (layoutVerified: false)` 및 `주민등록번호는 저장되지 않습니다. 다운로드 후 직접 입력하세요` 경고 배너 렌더링 | 완료 |
| ④ 다운로드 및 권한 분기 | T11 클라이언트 다운로드(CSV/XLSX/인쇄), 클릭 시 `logPiiDownload('dl.insurance', {count})`, 권한 없으면 탭 숨김 (서버 403 에러 표시), 클라이언트 `onSnapshot` 금지 | `useInsuranceFiling.ts`, `useInsuranceFiling.parts.ts`, `FilingDownload.tsx` 구현. `apiFetch` 기반 REST 호출, 클라이언트 `onSnapshot` 미사용, 권한별 탭 노출 제어 | 완료 |

## 2. 변형 입력 테스트 목록 (`insuranceView.logic.test.ts`)

1. `1. 빈 목록: 빈 장부 행 배열에 대해 요약 계산 및 불일치 배지 검사 안전 처리`
2. `2. 경고만 있는 장부: 모든 행에 mismatch_flags가 있는 경우 요약 및 배지 결정`
3. `3. 보수월액 null 행 표시: null/undefined/NaN 입력 시 미입력 반환 및 정상 금액 포맷팅`
4. `4. 긴 이름: 20자 초과 긴 이름 절삭 처리 및 빈 문자열 안전 처리`
5. `5. 월 미선택: null, undefined, 빈 문자열 및 잘못된 형식 유효성 검사`
6. `6. layoutVerified true/false 배너 결정: 배너 및 안내문구 노출 여부 판정`
7. `7. 모든 사용자 표시 문자열이 리터럴 키로만 구성됨 (소스 grep 테스트)`
8. `8. 탭 권한 및 뱃지 보조 로직 검증`

## 3. verify 실행 결과 (끝 10줄)

```
Test Files  2 passed (2)
Tests  11 passed (11)
Start at  22:44:30
Duration  1.23s (transform 350ms, setup 0ms, import 854ms, tests 46ms, environment 0ms)

[i18n-checker] Currently registered translation keys count: 7378
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (649) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 수정한 파일 목록 (`owns` 대조)

- `src/app/[lang]/hr/insurances/components/InsuranceTabs.tsx` (신규)
- `src/app/[lang]/hr/insurances/components/StatusTable.tsx` (신규, 189줄)
- `src/app/[lang]/hr/insurances/components/EventsTable.tsx` (신규, 194줄)
- `src/app/[lang]/hr/insurances/components/LedgerTable.tsx` (신규, 188줄)
- `src/app/[lang]/hr/insurances/components/FilingDownload.tsx` (신규, 149줄)
- `src/app/[lang]/hr/insurances/components/insuranceView.logic.ts` (신규, 172줄)
- `src/app/[lang]/hr/insurances/components/insuranceView.logic.test.ts` (신규, 194줄)
- `src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx` (수정, 149줄)
- `src/hooks/hr/useInsuranceFiling.ts` (신규, 194줄)
- `src/hooks/hr/useInsuranceFiling.parts.ts` (신규 parts, 103줄)
- `src/locales/ko.json` (신규 키 65개 추가, 0 BOM)
- `REPORT_HI5.md` (본 보고서)

## 5. attempt 2 — 모달 포털 적용 (2026-10-08)

### 수정한 파일 목록 (`owns` 대조)
- `src/app/[lang]/hr/insurances/components/EventsTable.tsx` (197줄, ModalPortal 적용)
- `src/app/[lang]/hr/insurances/components/StatusTable.tsx` (192줄, ModalPortal 적용)
- `REPORT_HI5.md`

### verify 실행 결과 (끝 10줄)
```
[Modal Portal] PASS: 903 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p4hi5


 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  22:52:33
   Duration  634ms (transform 106ms, setup 0ms, import 146ms, tests 33ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
