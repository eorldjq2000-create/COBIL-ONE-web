# PGR94-PUSH 실행 보고서

## 1. 실행 결과 요약
- **상태**: FAIL (`git push origin HEAD:main` exit code 1 — pre-push 하네스 거부)
- **실패한 게이트**: `i18n` (21/22 통과, 1 실패, 총 소요시간 2051.0s)

## 2. push 명령 출력 마지막 20줄
```
✅ [i18n-checker] 0 corrupted question-mark entries in ja.json.
✅ [i18n-checker] 0 corrupted question-mark entries in zh.json.
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Dynamic t(identifier) calls count (92) within ratchet limit (92).
✅ [i18n-checker] Hardcoded Korean JSX count (403) within ratchet limit (466).
[stderr]
❌ [i18n-checker] RATCHET EXCEEDED: Detected 1 missing other translation keys (Max allowed: 0)
  - Missing key: "전표를 불러오지 못했습니다." (Found in src/hooks/finance/journal/useJournalApi.ts)
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/app/[lang]/hr/mbo/components/MboContent.tsx
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
husky - pre-push script failed (code 1)
error: failed to push some refs to 'https://github.com/eorldjq2000-create/COBIL-ONE.git'
```

## 3. 하네스 요약표
```
========================================
              하네스 결과 요약           
========================================
게이트                  결과      소요
----------------------------------------
lint                 PASS     74.4s
i18n                 FAIL     13.9s
line-guard           PASS     14.5s
test-collection      PASS     12.8s
audit                PASS     17.4s
secret               PASS     15.1s
portal-auth-points   PASS     15.2s
kst-guard            PASS      9.3s
error-leak           PASS      5.5s
view-inline          PASS      8.1s
modal-portal         PASS      8.3s
route-params-guard   PASS      2.2s
firebase-ratchet     PASS      9.0s
direct-fetch-ratchet PASS      8.7s
client-secret        PASS      9.1s
typecheck            PASS     32.6s
typecheck:strict     PASS     31.5s
pg                   PASS    1153.6s
ui                   PASS    373.2s
coverage             PASS    369.8s
build                PASS     83.2s
api-smoke            PASS      1.0s
----------------------------------------
21/22 통과 (1 실패) — FAIL (총 소요시간: 2051.0s)
========================================
```

## 4. 실패한 게이트 세부 로그
```
--- [실패한 게이트 세부 로그] ---

========================================
❌ FAIL: i18n
========================================
[stdout]
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 11242
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 0
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 466
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 92
✅ [i18n-checker] 0 corrupted question-mark entries in ko.json.
✅ [i18n-checker] 0 corrupted question-mark entries in en.json.
✅ [i18n-checker] 0 corrupted question-mark entries in ja.json.
✅ [i18n-checker] 0 corrupted question-mark entries in zh.json.
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Dynamic t(identifier) calls count (92) within ratchet limit (92).
✅ [i18n-checker] Hardcoded Korean JSX count (403) within ratchet limit (466).
[stderr]
❌ [i18n-checker] RATCHET EXCEEDED: Detected 1 missing other translation keys (Max allowed: 0)
  - Missing key: "전표를 불러오지 못했습니다." (Found in src/hooks/finance/journal/useJournalApi.ts)
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/app/[lang]/hr/mbo/components/MboContent.tsx
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
```

## 5. verify 결과
- **verify 종료 코드**: `1`
- **`git log -1 --format=%H origin/main`**: `489977ad2a948030a9d7f8904e8e3ed400037dd0`
- **`git rev-parse HEAD`**: `64785dbc160bd6d6bdbea6b3c3635cdf9253d04e`
