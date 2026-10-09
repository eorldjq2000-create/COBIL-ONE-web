# REPORT — HF-6a 4대보험 신고 파일 화면 1차 (보기 중심)

## 1. 수행 결과 요약
- **목표**: 4대보험 신고 초안 탭에 주민번호 안내 카드 G1(1회성·ⓘ 다시 열기), 도움말 G7, 상단 띠 W1(사업장 정보 요약·진행 중 묶음 수·접기/펼치기), 묶음 목록 W7(상태 필터·KST 번호·375px 반응형 카드), 이벤트 표 기관별 칩 H9(근로복지공단·국민연금·건강보험) 구현.
- **결과**: 전체 구현 완료 및 검증 게이트 exit code 0 통과.

## 2. 변경/생성 파일 목록 (owns 대조)
- `src/hooks/hr/useFilingBatches.ts`: 신규 생성 (119줄)
- `src/app/[lang]/hr/insurances/filing/filingBatch.logic.ts`: 신규 생성 (129줄)
- `src/app/[lang]/hr/insurances/filing/filingBatch.logic.test.ts`: 신규 생성 (96줄)
- `src/app/[lang]/hr/insurances/filing/insuranceGuideText.logic.ts`: 신규 생성 (29줄)
- `src/app/[lang]/hr/insurances/filing/insuranceGuideText.logic.test.ts`: 신규 생성 (65줄)
- `src/app/[lang]/hr/insurances/filing/FilingSection.tsx`: 신규 생성 (91줄)
- `src/app/[lang]/hr/insurances/filing/FilingGuideCard.tsx`: 신규 생성 (92줄)
- `src/app/[lang]/hr/insurances/filing/FilingBatchList.tsx`: 신규 생성 (183줄)
- `src/app/[lang]/hr/insurances/filing/AgencyChips.tsx`: 신규 생성 (71줄)
- `src/app/[lang]/hr/insurances/components/HrInsurancesContent.tsx`: 수정 (156줄, 기준 165줄 이하)
- `src/app/[lang]/hr/insurances/components/EventsTable.tsx`: 수정 (199줄, 기준 200줄 이하)
- `src/locales/ko.json`: 신규 키 28개 추가 (BOM 없음)
- `src/locales/en.json`: 신규 키 31개 추가 (BOM 없음)
- `src/locales/ja.json`: 신규 키 31개 추가 (BOM 없음)
- `src/locales/zh.json`: 신규 키 31개 추가 (BOM 없음)
- `REPORT_HF-6a.md`: 본 보고서

## 3. EventsTable 및 HrInsurancesContent 변경 내역
### EventsTable.tsx
- `import AgencyChips from '../filing/AgencyChips';` 추가 (+1줄)
- `EventsTableProps`에 `eventMarks?: Parameters<typeof AgencyChips>[0]['marks'];` 추가 (기존 18행 내 병합)
- 컴포넌트 props 구조분해에 `eventMarks` 추가 (기존 23행 내 병합)
- 상태 칸 `<td>` 토글 버튼 뒤 `<AgencyChips eventId={ev.id} marks={eventMarks ?? []} />` 추가 (+1줄)
- 기존 197줄 → 최종 199줄 (최대 200줄 제한 준수)

### HrInsurancesContent.tsx
- `useFilingBatches`, `FilingSection` import 추가 (+2줄)
- `const batches = useFilingBatches(filing.events, activeTab === 'draft');` 훅 호출 추가 (+1줄)
- `activeTab === 'draft'` 블록 내 `<FilingSection profile={filing.profile} batches={batches} />` 마운트 및 EventsTable에 `eventMarks={batches.marks}` 전달 (+4줄)
- 기존 149줄 → 최종 156줄 (최대 165줄 제한 준수)

## 4. 추가한 로케일 키 수
- `ko.json`: 28개 키 추가
- `en.json`: 31개 키 추가
- `ja.json`: 31개 키 추가
- `zh.json`: 31개 키 추가
- BOM 검증: 전체 로케일 및 소스 파일 BOM 없음 (0xEF 0xBB 0xBF 미포함 검증 통과)

## 5. verify 실행 결과 (끝 10줄)
```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7826
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (80) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
Exit Code: 0
