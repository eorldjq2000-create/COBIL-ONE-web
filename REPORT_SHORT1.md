# REPORT_SHORT1

## 1. 변경 요약
- `src/app/[lang]/warehouse/shorts/components/types.ts`: `WarehouseShortsItem`에 `itemId`, `listId`, `name`, `safety`, `shortage`, `quantity` 필드 추가.
- `src/app/[lang]/warehouse/shorts/components/shorts.logic.ts`: `safetyOf`, `shortageQty`, `prQuantity`, `addDaysToKstDate`, `buildPrBody`, `canCreatePr` 순수 비즈니스 로직 구현.
- `src/app/[lang]/warehouse/shorts/components/shorts.logic.test.ts`: 단위 테스트 9건 작성 (Node 환경, Vitest 통과).
- `src/app/[lang]/warehouse/shorts/components/useShortsItems.ts`: `safetyOf` 적용, 안전재고 미설정 시 정직한 null 및 배지 문구 반영, `listId` 보존, 하드코딩 문구 다국어화, `toKstDateString` 적용, `toLocaleString` 제거.
- `src/app/[lang]/warehouse/shorts/components/useCreateShortagePr.ts`: 멱등키(`crypto.randomUUID`) 기반 구매요청 초안 생성 훅 구현, 실패 시 멱등키 보존 및 재시도, 성공 시 초기화 및 토스트/바로가기 링크 제공.
- `src/app/[lang]/warehouse/shorts/components/ShortsContent.tsx`: 행별 체크박스 선택, 상단 구매요청 버튼 (1~50개 활성, 51개 이상 문구 전환), 안전재고 미설정 배지 표시, 200줄 이하 유지.
- `src/locales/*.json`: 4개 언어(ko, en, ja, zh) 동일 키 12종 추가 (BOM 미포함).

## 2. 수정한 파일 목록 (owns 대조)
- [x] src/app/[lang]/warehouse/shorts/components/ShortsContent.tsx
- [x] src/app/[lang]/warehouse/shorts/components/useShortsItems.ts
- [x] src/app/[lang]/warehouse/shorts/components/types.ts
- [x] src/app/[lang]/warehouse/shorts/components/shorts.logic.ts
- [x] src/app/[lang]/warehouse/shorts/components/shorts.logic.test.ts
- [x] src/app/[lang]/warehouse/shorts/components/useCreateShortagePr.ts
- [x] src/locales/ko.json
- [x] src/locales/en.json
- [x] src/locales/ja.json
- [x] src/locales/zh.json
- [x] REPORT_SHORT1.md

## 3. verify 실제 출력 (끝 10줄)
```
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (649) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
exit code: 0
```
