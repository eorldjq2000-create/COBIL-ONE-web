# YE5 연말정산 화면 구현 보고서

## 1. 작업 번호별 대비 표

| 번호 | 요구사항 | 구현 상태 | 관련 파일 및 세부 구현 내용 |
|---|---|---|---|
| ① | DeductionForm 기본 항목만 입력, 나머지 항목 "이번 범위 밖" 비활성 목록 | 완료 | `src/app/[lang]/hr/year-end/components/DeductionForm.tsx`<br>- 기본공제 인원(본인 포함), 8~20세 자녀 수만 활성화<br>- 의료비/교육비/기부금/신용카드/주택/연금/월세 7종은 비활성 및 [범위 밖] 뱃지 처리<br>- ModalPortal 래핑 준수 |
| ② | SettlementTable: 총급여·결정세액·기납부·차감징수 문구 구분, warnings 뱃지 | 완료 | `src/app/[lang]/hr/year-end/components/SettlementTable.tsx`<br>- 색상뿐 아니라 `[추가징수] +150,000원`, `[환급] -250,000원`, `[정산세액 없음] 0원` 문구 명시<br>- DUPLICATE_MONTH, UNLOCKED_MONTH, JOURNAL_DIFF, DEFAULT_INPUT 우선순위 정렬 및 색상별 뱃지 표기 |
| ③ | `verified:false` 상단 고정 배너 + 확정 시 확인 체크박스(acknowledgeUnverified) | 완료 | `YearEndContent.tsx` 상단에 법정 고지 배너 상시 노출<br>`SettlementTable.tsx` 확정 모달(ModalPortal)에서 acknowledgeUnverified 체크박스 선택 필수화 |
| ④ | 영수증 인쇄(`window.print`, 인쇄 전용 CSS), 지급명세서 XLSX 다운로드(T11), SubscriptionGuard('hr') | 완료 | `ReceiptView.tsx`: window.print 및 print: 미디어 쿼리 최적화, 주민번호 칸 공란 표기<br>`useYearEnd.ts`: `loadExcelJsEngine` + `downloadWorkbook` + `logPiiDownload('dl.withholding')` 패턴 준수<br>`page.tsx`: `<SubscriptionGuard moduleId="hr">` 래핑 |
| ⑤ | 진입 링크 위치 제안 | 제안 | 기존 HR 메뉴 수정 금지 계약에 따라 코드 미수정.<br>**제안 위치**: `src/app/[lang]/hr/page.tsx` 내 네비게이션 카드 또는 `src/components/sidebar/Sidebar.tsx` / `HrLayoutGate.tsx`의 HR 서브메뉴에 `/${lang}/hr/year-end` 링크 추가 권장 |

## 2. 변형 입력 테스트 목록 (`yearEndView.logic.test.ts`)

21개 테스트 케이스 100% 통과:

1. **환급/추가징수/0 문구 분기**
   - `양수 금액은 [추가징수] 문구와 + 기호를 반환한다`
   - `음수 금액은 [환급] 문구와 - 기호를 반환한다`
   - `0원 금액은 [정산세액 없음] 문구를 반환한다`
   - `소수점 금액은 반올림 처리하여 포맷한다`
2. **경고 우선순위 정렬 및 뱃지 정보**
   - `정해진 우선순위(중복 > 미마감 > 전표차이 > 기본공제) 순으로 정렬한다`
   - `빈 배열이나 null/undefined 입력도 안전하게 빈 배열을 반환한다`
   - `알 수 없는 경고는 최하위 우선순위(99)를 부여받는다`
   - `getWarningInfo가 각 경고별 설명과 위험도(variant)를 올바르게 매핑한다`
3. **입력 폼 값 검증 (빈 문자열·소수·음수·자녀>부양)**
   - `정상 범위의 정수 입력은 유효성 검증을 통과한다`
   - `빈 문자열 입력은 에러를 반환한다`
   - `소수점(실수) 입력은 정수 에러를 반환한다`
   - `음수 입력은 범위 에러를 반환한다`
   - `기본공제 20명 초과 시 에러를 반환한다`
   - `8~20세 자녀 수가 본인을 제외한 부양가족 수(dependents - 1)를 초과하면 에러를 반환한다`
   - `본인 1인 단독 가구에서 자녀가 1명 이상이면 에러를 반환한다`
4. **verified 배너 결정**
   - `verified가 false, null, undefined이면 미검증 배너를 노출해야 한다`
   - `verified가 true이면 미검증 배너를 노출하지 않는다`
   - `미검증 안내 문구는 법정 고지 문구를 포함한다`
5. **12개월 미만 표시**
   - `12개월 이상인 경우 정상 12개월 라벨을 반환한다`
   - `12개월 미만인 경우 (12개월 미만) 표기를 포함한다`
   - `months 배열로부터 개월 수를 산출할 수 있다`

## 3. owns 범위 대조

수정 및 생성된 모든 파일은 `PLAN.md`의 `owns` 목록 내에 정확히 포함됩니다:
- `src/app/[lang]/hr/year-end/page.tsx` (12줄, <= 200줄)
- `src/app/[lang]/hr/year-end/components/YearEndContent.tsx` (180줄, <= 200줄)
- `src/app/[lang]/hr/year-end/components/SettlementTable.tsx` (185줄, <= 200줄)
- `src/app/[lang]/hr/year-end/components/DeductionForm.tsx` (163줄, <= 200줄)
- `src/app/[lang]/hr/year-end/components/ReceiptView.tsx` (132줄, <= 200줄)
- `src/app/[lang]/hr/year-end/components/yearEndView.logic.ts` (145줄, <= 200줄)
- `src/app/[lang]/hr/year-end/components/yearEndView.logic.test.ts` (169줄, <= 200줄)
- `src/hooks/hr/useYearEnd.ts` (185줄, <= 200줄)
- `src/locales/ko.json` (신규 50개 키 추가만)
- `REPORT_YE5.md` (본 보고서)

## 4. verify 실제 실행 결과 및 끝 10줄

- 실행 명령:
```bash
cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 ""src/app/[lang]/hr/year-end/page.tsx"" ""src/app/[lang]/hr/year-end/components/YearEndContent.tsx"" ""src/app/[lang]/hr/year-end/components/SettlementTable.tsx"" ""src/app/[lang]/hr/year-end/components/DeductionForm.tsx"" ""src/app/[lang]/hr/year-end/components/ReceiptView.tsx"" ""src/app/[lang]/hr/year-end/components/yearEndView.logic.ts"" ""src/app/[lang]/hr/year-end/components/yearEndView.logic.test.ts"" src/hooks/hr/useYearEnd.ts && npx vitest run ""src/app/[lang]/hr/year-end"" && npm run check-i18n && node scripts/harness/line-guard.mjs"
```
- 종료 코드: `0 (성공)`
- 끝 10줄 출력:
```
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
