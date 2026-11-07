---
intent: PGR10-K2 — 화면 연결 2차(영업·SCM). 데이터 처리가 있는 공용 컴포넌트·훅을 owns 로 잡아 화면 scm, orders/estimates, orders/estimates/new, orders/quotations, orders/sales-contracts 의 Firestore·옛 /api 호출을 v2 로 옮긴다. 자원 보강 R1(견적 합계·샘플 요청)이 통합에 들어가 막힘이 풀렸다.
risk: high
owns:
  - "src/app/[lang]/scm/*"
  - "src/app/[lang]/scm/components/**"
  - "src/app/[lang]/scm/__tests__/**"
  - "src/app/[lang]/orders/estimates/*"
  - "src/app/[lang]/orders/estimates/components/**"
  - "src/app/[lang]/orders/estimates/new/*"
  - "src/app/[lang]/orders/estimates/new/components/**"
  - "src/app/[lang]/orders/estimates/__tests__/**"
  - "src/app/[lang]/orders/quotations/*"
  - "src/app/[lang]/orders/quotations/components/**"
  - "src/app/[lang]/orders/quotations/__tests__/**"
  - "src/app/[lang]/orders/sales-contracts/*"
  - "src/app/[lang]/orders/sales-contracts/__tests__/**"
  - "src/components/sales/contracts/**"
  - src/hooks/sales/useClientPriceList.ts
  - "src/components/logistics/**"
  - "src/hooks/logistics/**"
  - vitest.ui.config.mts (include 두 줄만, 이미 있으면 그대로)
  - REPORT_PGR10-K2.md
owns_source: 클로드 확인(11-08 07:35, rebuild/pgr2-int e998f87c) — 서브에이전트 조사로 데이터 호출 위치 확인. ScmDashboardContent.tsx:5-6 getDocs, EstimatesContent.tsx:4·56·68, EstimatesNewContent.tsx:4·36·111, quotations useQuotations.ts:5·42·useQuotationForm.ts:44·110 (옛 trade quotations 경로), sales-contracts page.tsx:20·33, components/sales/contracts 의 ContractDetail:26·ContractSignedField:28·ConvertToContractModal:34·TerminateDialog:33·useContractPreview:28, hooks/sales/useClientPriceList.ts:19, hooks/logistics/useLogisticsPipeline.ts:4. 대응 자원 sales_purchase_sales.ts(sales-quotations:46, sales-quotation-lines:80, sales-contracts:109, sample-requests:138), master.ts(parties:11, items:51), inventory_logistics_logistics.ts(shipments:76). 1차(rebuild/pgr6-ui1)에서 estimates·quotations 를 옮긴 참고 코드가 A:/lanes/pgr6-ui1 에 있다(그대로 복사하지 말고 금지 목록 기준으로 다시 확인). 건드리지 않는 공용: components/documents/DocumentCompanyHeader.tsx(K3·K4 공유), components/SCM(설정 EDI 공유), components/common/parcel-tracking, hooks/masterItems(K6a 소유), hooks/useModuleGuard.ts.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint "src/app/[lang]/scm" "src/app/[lang]/orders/estimates" "src/app/[lang]/orders/quotations" "src/app/[lang]/orders/sales-contracts" src/components/sales/contracts src/hooks/sales/useClientPriceList.ts src/components/logistics src/hooks/logistics --ext .ts,.tsx --max-warnings=0 && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw" "src/app/[lang]/scm" "src/app/[lang]/orders/estimates" "src/app/[lang]/orders/quotations" "src/app/[lang]/orders/sales-contracts" src/components/sales/contracts src/hooks/sales/useClientPriceList.ts src/components/logistics src/hooks/logistics --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 1
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽고 그 규칙·할 일 0~3·REPORT 형식을 그대로 따른다.** REPORT 파일 이름은 REPORT_PGR10-K2.md. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이.

대상 화면: scm(대시보드), orders/estimates, orders/estimates/new, orders/quotations, orders/sales-contracts.
- 견적 합계는 서버가 계산한다(R1) — 화면에서 다시 계산해 보내지 마라.
- sales-contracts 의 남은 일수·표시 상태 같은 계산 열이 자원에 없으면 그 표시만 "준비 중" + 자원 보강 필요 표. 거래처 이름은 parties 목록(legal_name)으로 맞춘다.
- scm 대시보드가 쓰는 components/SCM/TradeLcInfoWidget 은 owns 밖이다 — 그 위젯은 그대로 두고 REPORT 에 적는다.
- verify 마지막 grep 은 owns 경로의 운영 코드 전체를 본다. 이번에 안 바꾼 기존 줄이 걸려도 owns 안이면 고쳐라. 문자열을 쪼개 피하지 마라.
