# REPORT_FA1 — 고정자산 순수 로직 + 처분손익 계정

## 1. 작업 번호별 대비 표

| 작업 | 계획 요구사항 | 구현 내용 및 결과 | 상태 |
|---|---|---|---|
| Task 1 | `accountChart.ts` 914/954 추가, `defaultAccounts.ts` 설명, `accountChart.test.ts` 41→43 | 914(유형자산처분이익, 수익), 954(유형자산처분손실, 비용) 추가 완료. `defaultAccounts.ts` 설명 2건 추가. `accountChart.test.ts` 계정 개수 43으로 갱신 완료 | 완료 |
| Task 2 | `fixedAsset.schema.ts` Zod 입력 검증 스키마 및 `assertDepStartAligned` 구현 | Create/Update/Dispose/Run 스키마 구현. safe integer, YYYY-MM 정규식 검증, `residual_value < cost`, 서비스연도 경계 검사 함수 구현 완료 | 완료 |
| Task 3 | `schedule.ts` 날짜 및 감가상각 스케줄 계산 로직 구현 | `nextMonth`, `lastDayOfMonth`(Date.UTC 기반), `serviceMonthIndex`, `monthlyDepreciation` 구현. `calculateDepreciation` 재사용 및 유효잔존/12개월 잔차 흡수/마지막 달 캡 반영 완료 | 완료 |
| Task 4 | `journals.ts` 전표 라인 빌더 및 차대 균형 검증 | `buildDepreciationLines`(818 차/213 대), `buildDisposalLines`(손익 계산, 0원 라인 제거, 차대 균형), `FixedAssetJournalError`(status 400) 구현 완료 | 완료 |
| Task 5 | 단위 테스트 3종 작성 및 100% 통과 | `fixedAsset.schema.test.ts`, `schedule.test.ts`, `journals.test.ts` 신규 작성 및 전수 통과 | 완료 |

## 2. 변형 입력 테스트 이름 목록

### Schema Tests (`fixedAsset.schema.test.ts`)
1. `valid input parses successfully with defaults`
2. `rejects invalid cost variants (0, negative, float, 1e21, string, NaN, boolean)`
3. `rejects residual_value >= cost`
4. `rejects invalid month formats ("2026-13", "2026-00", "2026-1")`
5. `rejects dep_start_month earlier than acquired_at month`
6. `rejects declining balance with opening accumulated not on year boundary`
7. `accepts declining balance with opening accumulated on exact year boundary`
8. `assertDepStartAligned unit validation`
9. `DisposeFixedAssetSchema validates disposed_at and disposal_proceeds`
10. `RunDepreciationSchema validates month format`

### Schedule Tests (`schedule.test.ts`)
1. `nextMonth and lastDayOfMonth handle year boundaries and leap years`
2. `serviceMonthIndex calculates month diff and rejects earlier months`
3. `straight-line 1 year, 3 years, 50 years with exact final month cap (sum == cost - residual)`
4. `declining balance with residual 0 leaves 1,000 KRW at the end of useful life`
5. `declining balance 12-month sum exactly equals annual depreciation (12th month absorbs remainder)`

### Journal Tests (`journals.test.ts`)
1. `buildDepreciationLines generates balanced 818 Dr / 213 Cr lines`
2. `buildDepreciationLines throws FixedAssetJournalError on invalid amounts`
3. `buildDisposalLines handles gain scenario (proceeds > book value)`
4. `buildDisposalLines handles loss scenario (proceeds < book value)`
5. `buildDisposalLines handles break-even scenario (omits gain/loss lines)`
6. `buildDisposalLines handles 0 proceeds (omits 103 cash line)`
7. `buildDisposalLines handles proceeds > cost scenario`
8. `buildDisposalLines rejects invalid inputs`

## 3. verify 실행 결과 끝 10줄

```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
