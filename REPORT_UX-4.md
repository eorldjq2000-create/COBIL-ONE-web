# REPORT_UX-4 — 다크모드 화이트 박스 정리 (UX-4)

## 개요
- 작업 디렉토리: `C:\tmp\mydb-cloud`
- 계약: `UX-4` (`docs/plans/ROADMAP100/UX-4.md`)
- 목적: 다크모드에서 흰 박스(`bg-white`)가 그대로 노출되는 화면 컴포넌트들에 `dark:` 대응 클래스 추가 (인쇄 전용 컴포넌트 제외).

## 수정된 파일 목록 (owns 대조)
1. `src/components/ui/glass-switch.tsx`
2. `src/components/finance/journal/JournalEntryImageModal.tsx`
3. `src/components/common/PermissionGuard.tsx`
4. `src/components/PayStubViewer.tsx`
5. `src/components/PwaInstallPrompt.tsx`
6. `src/components/trade/FieldPanel.tsx`
7. `src/components/trade/LcCheckTable.tsx`
8. `src/components/trade/LcForm.tsx`
9. `src/components/trade/LcList.tsx`
10. `src/components/trade/ReviewSplit.tsx`
11. `src/components/trade/TradeDocHeader.tsx`
12. `src/components/trade/TradeDocList.tsx`
13. `src/components/trade/TradeUpload.tsx`
14. `src/components/mobile/MobileBarcodeScanner.tsx`
15. `src/components/mobile/MobileRightDrawer.tsx`
16. `src/components/mobile/modals/MobileStockInOutModal.tsx`
17. `src/app/[lang]/orders/trade-docs/[id]/page.tsx`
18. `src/app/[lang]/finance/components/NetIncomeCard.tsx`
19. `src/app/[lang]/landing/LandingCtaAndFooter.tsx`
20. `src/app/[lang]/landing/LandingDetailModals.tsx`
21. `src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx`
22. `src/app/[lang]/production/qc/components/QcCoaModal.tsx`
23. `src/app/[lang]/mobile/dashboard/components/MobileAiBriefingBanner.tsx`

## 주요 변경 내용 (Before / After 요약)
모든 수정 파일에 대해 아래와 같이 다크모드 쌍이 추가되었습니다:
- `bg-white` → `bg-white dark:bg-neutral-950`
- `border-gray-200` → `border-gray-200 dark:border-neutral-800`
- `text-gray-900` → `text-gray-900 dark:text-neutral-100`
- `text-gray-500` / `text-gray-600` → `text-gray-500 dark:text-neutral-400`
- `text-gray-700` / `text-gray-800` → `text-gray-700 dark:text-neutral-300` / `dark:text-neutral-200`

## 제외된 파일 (인쇄 전용, 지침 준수)
- `src/app/[lang]/orders/quotations/components/QuotationPrintModal.tsx`
- `src/app/[lang]/orders/shipments/components/DeliveryNoteModal.tsx`
- `src/components/QuotationTemplate.tsx`
- `src/components/sales/contracts/SalesContractPrint.tsx`

## 제약 사항 준수 확인
- 모든 수정 파일의 줄 수는 199라인 이하 (`wc -l <= 199`)입니다.
- UTF-8 BOM 없음.
- 런타임 동작 변경 없이 순수 Tailwind CSS 클래스(`dark:`) 추가만 수행했습니다.
