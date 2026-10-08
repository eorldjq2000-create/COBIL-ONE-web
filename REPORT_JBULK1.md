# REPORT_JBULK1: 승인 대기 전표 일괄 확정

## 1. 개요 및 의사결정
- **배경**: 전표를 한 건씩만 확정할 수 있어 월말 승인 대기 전표 처리 시 반복 클릭이 발생하는 불편 해소.
- **방식**: 일괄 전용 API 대신 마감월 잠금 검사, 차대 균형 검사, 건별 WORM 감사 로그가 완비된 단건 확정 API(`/api/finance/journal/status`)를 100건 단위로 분할 호출.
- **불일치 처리**: 차대 불일치(409) 발생 시 불일치 전표 id를 제외하고 1회 재시도하여 정상 전표는 확정하고 불일치 전표만 보존.
- **중단 처리**: 회계 마감월 잠금(409) 또는 서버 에러 발생 시 후속 묶음 실행을 안전하게 즉시 중단.

## 2. 수정한 파일 목록 (`owns` 대조)
- `src/app/[lang]/finance/journal-entries/components/journalBulk.logic.ts` (신규, 99줄)
- `src/app/[lang]/finance/journal-entries/components/journalBulk.logic.test.ts` (신규, 142줄)
- `src/app/[lang]/finance/journal-entries/components/JournalBulkConfirmButton.tsx` (신규, 98줄)
- `src/app/[lang]/finance/journal-entries/components/JournalEntriesContent.tsx` (수정, 174줄)
- `src/locales/ko.json` (수정)
- `src/locales/en.json` (수정)
- `src/locales/ja.json` (수정)
- `src/locales/zh.json` (수정)
- `REPORT_JBULK1.md` (신규)

*모든 파일 200줄 이하 원칙 준수, owns 밖 수정 없음.*

## 3. 항목별 구현 내역
1. **`journalBulk.logic.ts`**:
   - `chunkIds(ids, size=100)`: 중복 제거 및 순서 유지하며 100건 단위 분할.
   - `bulkConfirm(ids, post)`: 청크별 순차 호출, 200 합산, 409 unbalanced_ids 분리 및 1회 재시도, 마감월/서버에러 즉시 중단.
2. **`journalBulk.logic.test.ts`**:
   - 250건 100·100·50 분할 테스트
   - 중복 ID 제거 테스트
   - 200 성공 합산 테스트
   - 차대 불일치 2건 제외 후 1회 재시도 및 반영 테스트
   - 재시도 실패 시 중단 테스트
   - 마감월 잠금 시 후속 청크 0회 호출 및 중단 테스트
   - 500 에러 시 즉시 중단 테스트
   - 빈 배열 전달 시 post 0회 호출 테스트 (총 9개 테스트 통과)
3. **`JournalBulkConfirmButton.tsx`**:
   - `hasPermission(appUser, 'canWriteFinance')` 권한 체크 및 `!visible` / 대상 0건 시 렌더 차단
   - 버튼 텍스트: `(t('journal.bulk.confirm') || '표시 중 대기 전표 일괄 확정') + ' (' + n + ')'`
   - 클릭 시 `window.confirm(t('journal.bulk.confirm_ask') ...)` 확인 후 진행
   - 진행 중 disabled 상태 제어로 중복 클릭 방지
   - 완료 후 toast 알림(확정 n건, 건너뜀 n건, 차대 불일치로 제외 n건, 중단 사유) 및 `onDone()` 호출
4. **`JournalEntriesContent.tsx`**:
   - `onlyDraft` 체크박스 줄 우측에 `<JournalBulkConfirmButton entries={displayEntries} visible={onlyDraft} onDone={loadEntries} />` 추가
5. **다국어 로케일 4종 (`ko`, `en`, `ja`, `zh`)**:
   - `journal.bulk.confirm`, `journal.bulk.confirm_ask` 키 4개 언어 등록 완료

## 4. 검증 결과 (`verify` exit 0)
명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/[lang]/finance/journal-entries/components && npx vitest run src/app/[lang]/finance src/app/api/finance/journal && npm run check-i18n && node scripts/harness/line-guard.mjs
```
Exit code: 0

검증 출력 마지막 10줄:
```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 5. 범위 외 특이사항
- 처리하지 못한 항목: 없음
- 범위 밖이라 수정하지 않은 사항: 없음
