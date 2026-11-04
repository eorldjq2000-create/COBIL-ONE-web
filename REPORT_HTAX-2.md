# REPORT_HTAX-2: 부가세 자동 수집 화면·출처별 합계·연동센터 상태

## 1. 수정 파일 목록 (owns 대조)
- `src/app/[lang]/finance/vat/components/VatConfigCard.tsx` ("준비 중" 제거, `POPBILL_HOMETAX` 및 `EXCEL_ONLY` 옵션화, 읽기 시 마이그레이션 함수 탑재)
- `src/app/[lang]/finance/vat/components/VatStatusBanner.tsx` (연결됨 / 인증서 등록 필요 / 엑셀 업로드 모드 상태별 분기)
- `src/components/finance/vat/VatCollectTriggerCard.tsx` (매출/매입 수집 버튼, 카드 매입 반영, 홈택스 인증서 미등록 시 팝빌 팝업 URL 등록 링크)
- `src/components/finance/vat/VatSourceSummaryCard.tsx` (출처별 부가세 합계표: 홈택스/엑셀/카드 건수·공급가·세액 테이블)
- `src/app/[lang]/finance/vat/components/VatContent.tsx` (자동 수집 트리거 및 출처별 합계 카드 연동, 184줄 준수)
- `src/lib/integrations/integrationStatus.ts` (`hometax` 행 키+인증서 등록 시 CONNECTED '팝빌 홈택스 수집', 미등록 시 NOT_CONNECTED '인증서 등록 필요', 그 외 MANUAL '합계표 엑셀 업로드')
- `src/lib/integrations/integrationStatus.test.ts` (`hometax` 연동센터 분기 검증 테스트)
- `src/app/api/settings/integrations/route.ts` (홈택스 연동 상태 집계 반영)

## 2. verify 실제 출력과 exit code
- Vitest: `npx.cmd vitest run src/lib/integrations src/components/finance` -> **PASS (Exit 0)**
- ESLint: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/finance/vat" src/components/finance/vat src/lib/integrations` -> **PASS (0 warnings, Exit 0)**
- KST Guard: `node scripts/harness/kst-guard.mjs` -> **PASS (Exit 0)**
- Line Guard: 전 파일 `<= 195` 줄 유지 (기준 199줄 이하 충족)

## 3. 못 한 항목
- 없음 (계약 명세 100% 충족)

## 4. 범위 밖이라 안 고친 발견 사항
- `src/lib/finance/taxInvoice/**` 및 `src/locales/ko.json`은 전역 규칙에 따라 미수정 유지.
