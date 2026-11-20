# REPORT_PGR150-JBULK2

## 1. 수정·생성 파일 및 줄 수 (`wc -l`, `owns` 범위 내)

| 파일 | 줄 수 (`wc -l`) | 비고 |
| --- | ---: | --- |
| `src/server/finance/w4/bulkConfirm.ts` | 33 | 신규: 건별 `SAVEPOINT` 일괄 확정 로직 |
| `src/app/api/v2/journal-entries/bulk-confirm/route.ts` | 12 | 신규: `POST /api/v2/journal-entries/bulk-confirm` |
| `tests/pg/pgr150_journal_bulk_confirm.test.ts` | 84 | 신규: PG 통합 테스트 5건 |
| `src/app/[lang]/finance/journal-entries/components/journalBulk.logic.ts` | 68 | 수정: v2 응답 규격 및 `describeFailures` 반영 |
| `src/app/[lang]/finance/journal-entries/components/journalBulk.logic.test.ts` | 120 | 수정: v2 규격 테스트 및 `describeFailures` 추가 |
| `src/app/[lang]/finance/journal-entries/components/JournalBulkConfirmButton.tsx` | 105 | 수정: v2 라우트 호출 및 `Idempotency-Key`·실패 요약 |
| `src/app/[lang]/finance/journal-entries/components/types.ts` | 44 | 수정: `JournalEntry.row_version?: string` 추가 |
| `src/locales/ko.json` | 11304 | 수정: `"전표를 불러오지 못했습니다."` 키 추가 |
| `src/locales/en.json` | 10696 | 수정: `"전표를 불러오지 못했습니다."` 키 추가 |
| `src/locales/ja.json` | 10655 | 수정: `"전표를 불러오지 못했습니다."` 키 추가 |
| `src/locales/zh.json` | 10653 | 수정: `"전표를 불러오지 못했습니다."` 키 추가 |

## 2. `verify` 실행 결과 (exit code 0)

- `npx vitest run src/app/[lang]/finance/journal-entries/components/journalBulk.logic.test.ts src/server/modules/routeModuleMap.test.ts`: `Test Files  2 passed (2)`, `Tests  15 passed (15)`
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr150_journal_bulk_confirm.test.ts tests/pg/w4_f_journal_atomicity.test.ts`: `Test Files  2 passed (2)`, `Tests  8 passed (8)`
- `npx tsc --noEmit -p tsconfig.json`: exit 0 (출력 없음)
- `node scripts/harness/line-guard.mjs`: `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- `node scripts/harness/modal-portal-guard.mjs`: `[Modal Portal] PASS: 1464 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)`
- `node scripts/harness/view-inline-guard.mjs`: `PASS view-inline guard: 0 violations found`
- `npm run check-i18n`: `✅ [i18n-checker] All i18n checks passed cleanly!` (0 corrupted question-mark entries 넷, RATCHET EXCEEDED 0건)
- `npm run lint`: `[lint-flat] errors=0 warnings=217 max=220`

## 3. 바꾼 시험 3건 (`journalBulk.logic.test.ts`)

| 옛 시험 이름 | 새 시험 이름 |
| --- | --- |
| `불일치 2건 섞인 묶음: 2건 빼고 재시도 1회 실행 후 posted 반영 및 unbalanced 2건 수집` | `차대 불일치 2건은 unbalanced 로 모으고 같은 묶음을 다시 보내지 않는다` |
| `재시도도 409면 그 묶음 중단하고 stoppedReason에 서버 error 설정` | `409 응답이면 중단하고 stoppedReason 에 서버 error.message 를 쓴다` |
| `마감월 409 시 이후 묶음 post 0회 호출하고 중단` | `마감된 달 전표는 failed 에 PERIOD_CLOSED 로 남고 다음 묶음은 계속 보낸다` |
