# REPORT_LV1H2

## 바꾼 파일 목록
- `src/locales/ko.json`
- `src/locales/en.json`
- `src/locales/ja.json`
- `src/locales/zh.json`
- `package.json`
- `package-lock.json`
- `REPORT_LV1H2.md`

## `npm ls zod --package-lock-only` 결과
```text
my-db@1.0.0 A:\lanes\lv1-h2
+-- @ai-sdk/google@4.0.44
| +-- @ai-sdk/provider-utils@5.0.27
| | `-- zod@4.6.7 deduped
| `-- zod@4.6.7 deduped
+-- @ai-sdk/openai@4.0.42
| `-- zod@4.6.7 deduped
+-- @google/genai@2.17.1
| `-- @modelcontextprotocol/sdk@1.32.1
|   +-- zod-to-json-schema@3.25.2
|   | `-- zod@4.6.7 deduped
|   `-- zod@4.6.7 deduped
+-- ai@7.0.66
| +-- @ai-sdk/gateway@4.0.52
| | `-- zod@4.6.7 deduped
| `-- zod@4.6.7 deduped
+-- firebase-tools@15.34.2
| `-- zod@4.6.7 deduped
+-- javascript-obfuscator@5.10.1
| `-- @vercel/blob@2.9.0
|   `-- @vercel/oidc@3.8.10
|     `-- @vercel/cli-config@0.3.1
|       `-- zod@4.6.7 deduped
+-- kordoc@4.25.12
| `-- zod@4.6.7 deduped
`-- zod@4.6.7
```

## verify 결과 마지막 10줄 (`npm run check-i18n && node scripts/harness/audit-guard.mjs`, exit 0)
```text
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/app/[lang]/hr/mbo/components/MboContent.tsx
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Audit Guard] Running npm audit --json...
[Audit Guard] Running npm audit --omit=dev --json...
[Audit Guard] 현재 취약점: critical=0, high=0, moderate=29, low=1 (기준선: critical=0, high=0)
[Audit Guard] PASS: 보안 취약점 래칫 검사를 통과했습니다.
```
