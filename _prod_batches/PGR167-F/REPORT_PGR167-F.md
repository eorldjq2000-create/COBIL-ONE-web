# PGR167-F 작업 보고서

## §1 실패 확인
- `src/lib/hr/leaveDisplay.test.ts`: 모듈 미존재(`Cannot find module './leaveDisplay'`)로 suite 실패
- `src/lib/hr/leaveErrorText.test.ts`: 모듈 미존재(`Cannot find module './leaveErrorText'`)로 suite 실패
- `src/lib/hr/leaveHStrings.test.ts`: `H 화면 문구는 중복 없이 4개 언어 파일 모두에 키로 있다` 실패 (73개 키 누락)
- `src/components/hr/__tests__/leaveBalanceCards.ui.test.tsx`: 모듈 미존재(`Failed to resolve import "../leave/LeaveBalanceCards"`)로 suite 실패

## 각 § 결과
- §2 `src/lib/hr/leaveDisplay.ts`: `leaveStatusLabel`, `adminLeaveStatusLabel`, `weekdayCount`(UTC 기반), `suggestedHours` 구현 완료
- §3 `src/lib/hr/leaveErrorText.ts`: 22개 오류 코드 및 기본 문구 매핑 구현 완료 (`t('...')` 리터럴 호출)
- §4 `src/hooks/hr/useLeaveBalance.ts`: `formatDaysAndHours` 유지, `formatGrantBasis`에 `LOW_ATTENDANCE_MONTHLY` 추가, PG `LeaveBalanceView` 타입·`hasProjected`·`useLeaveBalance` 훅 구현 완료
- §5 `src/components/hr/LeaveGrantHistory.tsx`: `GrantView[]` props 기반으로 재작성, `소멸` 문구 제거, `useId` 적용 완료
- §6 `src/components/hr/leave/LeaveBalanceCards.tsx`: 연차/월차 카드, 예상 포함 안내, 부족 표시, 상태 띠(계약 종료·불일치·공휴일), admin 재직일 줄, 부여 내역 연동 완료 (199줄 이하)
- §7 번역 파일 추가 키 수:
  - `src/locales/ko.json`: +96 (H 문구 94 + `check-i18n` 기존 누락 2)
  - `src/locales/en.json`: +103 (H 문구 101 + `check-i18n` 기존 누락 2)
  - `src/locales/ja.json`: +103 (H 문구 101 + `check-i18n` 기존 누락 2)
  - `src/locales/zh.json`: +103 (H 문구 101 + `check-i18n` 기존 누락 2)

## verify 실행 결과 (마지막 20줄)
- `vitest` 단위 시험: 3 files, 9 passed
- `vitest` UI 시험: 2 files, 16 passed
- `tsc --noEmit -p tsconfig.json`: exit 0
- `npm run check-i18n` / 가드 5종 / `npm run lint`:
```text
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/app/[lang]/hr/mbo/components/MboContent.tsx
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1469 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 77개 (기준선: 129개)
[Direct-Fetch Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 77 < 기준선 129
[Test Collection] PASS: 미수집 4개(기준선 4개)

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
