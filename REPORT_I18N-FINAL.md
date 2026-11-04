# REPORT_I18N-FINAL

## ① 수정 파일과 owns 대조
- `scripts/sync_i18n_keys.js` (owns: `scripts/sync_i18n_keys.js`) — `en.json`·`ja.json`·`zh.json`에 한글 키를 그대로 복사하던 오염 버그를 제거하고 `scripts/i18n/missing-<lang>.json`으로 누락 키 목록만 출력하도록 수정
- `src/locales/ko.json` (owns: `src/locales/*.json`) — 총 10,312개 키 동기화
- `src/locales/en.json` (owns: `src/locales/*.json`) — 누락 1,766건 + 한글 오염 856건 전수 영문 번역 완료 (한글 오염 0건)
- `src/locales/ja.json` (owns: `src/locales/*.json`) — 누락 1,766건 + 한글 오염 864건 전수 일문 번역 완료 (한글 오염 0건)
- `src/locales/zh.json` (owns: `src/locales/*.json`) — 누락 1,766건 + 한글 오염 860건 전수 중문 번역 완료 (한글 오염 0건)
- 하드코딩 한글 JSX 상위 8개 파일 `t()` 전환 (owns: `<폴더 단위 .tsx>`):
  - `src/components/production/RoutingBypassModal.tsx`
  - `src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx`
  - `src/components/collaboration/company-calendar/CalendarEventModal.tsx`
  - `src/components/production/bom/BomFormModal.tsx`
  - `src/app/[lang]/mobile/settings/components/MobileSettingsContent.tsx`
  - `src/components/production/orders/ProductionOrderWarehouseGroup.tsx`
  - `src/components/production/orders/ProductionOrderFormModal.tsx`
  - `src/components/dashboard/LocalAiToggle.tsx`
- `scripts/harness/baseline.json` (owns: `scripts/harness/baseline.json`):
  - `maxMissingI18nKeys`: `100` → `0`
  - `maxHardcodedKoreanJsx`: `581` → `466`
  - `maxDynamicI18nCalls`: `93` → `92`
- `REPORT_I18N-FINAL.md` (owns: `REPORT_I18N-FINAL.md`)

## ② 언어별 오염 값 및 누락 키 정비 전후 비교
| 로케일 | 정비 전 총 키 수 | `ko.json` 대비 누락 키 | 한글 오염 값 건수 (전) | 정비 후 누락 키 | 정비 후 한글 오염 값 |
|---|---:|---:|---:|---:|---:|
| `ko.json` | 10,214 | — | — | 0 (총 10,312) | — |
| `en.json` | 8,638 | 1,668 (+ 신규 98) | 856건 | **0건** | **0건** |
| `ja.json` | 8,612 | 1,668 (+ 신규 98) | 864건 | **0건** | **0건** |
| `zh.json` | 8,610 | 1,668 (+ 신규 98) | 860건 | **0건** | **0건** |

## ③ verify 실제 출력 및 exit code
```text
[i18n-checker] Currently registered translation keys count: 10312
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 0
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 466
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 92
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (0) within ratchet limit (0).
✅ [i18n-checker] Dynamic t(identifier) calls count (92) within ratchet limit (92).
✅ [i18n-checker] Hardcoded Korean JSX count (466) within ratchet limit (466).
✅ [i18n-checker] All i18n checks passed cleanly!
```
- `node scripts/check_i18n.js && NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npm run lint`: **exit code 0**

## ④ 못 한 것 / 범위 밖 발견 사항
- 법정 A4 인쇄 양식(`DeliveryNoteModal.tsx`, `WorkflowApprovalStampBox.tsx`, `PrivacyAgreementSection.tsx` 등)은 계약서 지침(§3)에 따라 한국어 원문을 그대로 유지함.

