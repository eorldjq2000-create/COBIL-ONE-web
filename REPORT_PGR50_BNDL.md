# REPORT_PGR50_BNDL

## 1. 바꾼 파일 및 줄 수 (Only owns)

- `src/server/portal/w4/summary.ts:44` (+1줄)
  - `AND oi.ledger_side = 'AR'` 추가 (AP 매입 미결이 receivable_balance 에 섞이지 않도록 차단)
- `src/server/portal/w4/ledger.ts:74, 91, 103` (+4줄)
  - `let truncated = false;`, `entries.length >= 500` 초과 시 `truncated = true;` 설정 및 반환 객체에 `truncated` 포함
- `src/server/portal/w4/types.ts:138` (+1줄)
  - `PortalLedgerStatementDto` 에 `truncated: boolean;` 추가
- `src/lib/portal/client/types.ts:178` (+1줄)
  - `PortalLedgerResponse` 에 `truncated?: boolean;` 추가
- `src/app/[lang]/portal/ledger/page.tsx:127-133, 172-173` (+8줄)
  - `<div className="overflow-x-auto">` 바로 앞에 `<>{data.truncated && (<p role="status" ...>{t('최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.')}</p>)}` 삽입
- `src/locales/ko.json:9065` (+1줄)
  - `"최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.": "최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.",`
- `src/locales/en.json:9178` (+1줄)
  - `"최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.": "Only the latest 500 entries are shown. Narrow the date range.",`
- `src/locales/ja.json:9209` (+1줄)
  - `"최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.": "最新500件のみ表示されます。期間を絞って照会してください。",`
- `src/locales/zh.json:9095` (+1줄)
  - `"최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.": "仅显示最近500条记录。请缩小查询期间。",`
- `src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx:12` (-1줄)
  - 중복 import `import '@/lib/v2/__tests__/idem_b6.ui.test';` 1줄 삭제
- `tests/pg/pgr50_portal_bundle.test.ts` (신규 180줄, 200줄 이하 준수)
  - §0 실패 선행 검증 및 통합 번들 단위 테스트 3건 작성

## 2. 시험 3개의 처음 실패 → 통과 기록

| 시험 항목 | 처음 실행 결과 (실패) | 수정 후 실행 결과 (통과) |
|---|---|---|
| 1. 포털 미수 잔액은 AP 미결을 더하지 않는다 | `AssertionError: expected 170000 to be 130000` (AP 미결 40000원이 합산되어 실패) | `expect(body.receivable_balance).toBe(130000)` **PASS** (AR 조건으로 AP 제외) |
| 2. 원장 명세는 500건까지만 주고 truncated true 를 준다 | `AssertionError: expected undefined to be true` (truncated 필드 미존재로 실패) | `entries.length === 500`, `truncated === true`, `balance === 501000` **PASS** |
| 3. 500건 이하면 truncated false | `AssertionError: expected undefined to be false` (truncated 필드 미존재로 실패) | `entries.length === 3`, `truncated === false` **PASS** |

## 3. 로캘 4개 파일 JSON 파싱 검증 결과

실행 명령:
```bash
node -e "['ko','en','ja','zh'].forEach(l => { const p = 'src/locales/' + l + '.json'; JSON.parse(require('fs').readFileSync(p)); console.log(l, 'OK'); });"
```

출력:
```text
ko OK
en OK
ja OK
zh OK
```
4개 언어 로캘 파일 모두 이상 없이 파싱 완료 (문법 에러 0건, 키 1개 추가 외 diff 0줄).

## 4. verify 명령 전체 실행 및 출력 (마지막 20줄)

실행 명령:
```bash
npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr50_portal_bundle.test.ts tests/pg/w4_u_summary_delivery.test.ts tests/pg/pgr47_portal_ledger_statement.test.ts tests/pg/pgr48_portal_ledger_boundary.test.ts && npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__ src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx src/lib/v2/__tests__/idem_b6.ui.test.tsx && npx vitest run src/app/api/portal/isolation.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run check-i18n && npm run lint
```

결과: **Exit code 0 (All passed)**

출력 마지막 20줄:
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Modal Portal] PASS: 1430 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 11183
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 0
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 466
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 92
✅ [i18n-checker] 0 corrupted question-mark entries in ko.json.
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (0) within ratchet limit (0).
✅ [i18n-checker] Dynamic t(identifier) calls count (91) within ratchet limit (92).
✅ [i18n-checker] Hardcoded Korean JSX count (401) within ratchet limit (466).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/app/[lang]/hr/mbo/components/MboContent.tsx
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
✅ [i18n-checker] All i18n checks passed cleanly!

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```
