# REPORT_PGR9-K1: 무역·수출입 화면 v2 엔진 이전 보고서

## 1. 개요 및 화면·컴포넌트별 전환 결과

| 화면 / 컴포넌트 | 결과 | 설명 |
|---|---|---|
| `orders/imports` (수입 건 목록 및 관리) | **옮김** | `import-shipments` v2 리소스 조회, 등록, 상태 전이 및 `parties` 조인 완료. |
| `orders/imports` (선적/통관 탭) | **옮김** | 선적 정보 업데이트(`import-shipments`) 및 통관 신고 내역(`customs-declarations`) v2 연동. |
| `orders/imports` (부대비용/배부/결제 탭) | **부분/보류** | 부대비용(`landed-costs`) 목록 조회 및 신규 등록 POST는 v2 자원 연동 완료(listColumns 키만 사용). 서버단 원가 배부 계산 엔진 및 외환 결제 API 미제공으로 해당 기능은 "준비 중" 표기. |
| `orders/trade-docs` (무역 서류 목록) | **옮김** | `trade-documents` v2 리소스 조회 및 `TradeV2Provider`를 통한 `useV2Realtime(companyId, ['trade_document'])` 실시간 구독 연동 완료. |
| `orders/trade-docs` (서류 업로드/OCR) | **보류** | v2 리소스에 파일 직접 OCR 및 자동 필드 추출 엔드포인트 미제공으로 "준비 중" 표기. |
| `orders/trade-docs/[id]` (서류 상세) | **옮김** | `trade-documents` v2 단건 조회(`setDoc`) 및 삭제(`DELETE` + `Idempotency-Key`) 연동 완료. `trade-documents` listColumns 키(`document_no`, `trade_type`, `document_type`, `file_object_id`, `status`, `created_at`)만 화면에 표시하며, 필드 심사는 "준비 중" 표기. |
| `orders/trade-docs/lc` (신용장 관리) | **옮김** | `letter-of-credits` v2 리소스 조회, 등록, 수정, 삭제 및 `TradeV2Provider`를 통한 `useV2Realtime(companyId, ['letter_of_credit'])` 실시간 갱신 완료. |

---

## 2. 사용된 v2 자원 및 필드 (`src/server/resources/domains/sales_purchase_trade.ts`)

- **`trade-documents`** (18-49행)
  - 사용 필드: `document_no` (33행), `trade_type` (25, 34행), `document_type` (26, 35행), `file_object_id` (27, 36행), `status` (37행), `created_at` (38행)
- **`letter-of-credits`** (51-76행)
  - 사용 필드: `lc_no` (57, 66행), `party_id` (58, 67행), `currency_code` (59, 68행), `amount` (60, 69행), `expires_on` (61, 70행), `status` (71행)
- **`import-shipments`** (78-111행)
  - 사용 필드: `document_no` (93행), `supplier_id` (84, 94행), `incoterm` (85, 95행), `vessel_or_flight` (86, 96행), `shipped_on` (87, 97행), `arrived_on` (88, 98행), `status` (99행)
- **`customs-declarations`** (113-136행)
  - 사용 필드: `import_shipment_id` (119, 128행), `declaration_no` (120, 129행), `declared_on` (121, 130행), `hs_code` (122, 131행), `customs_amount_krw` (123, 132행)
- **`landed-costs`** (138-160행)
  - 사용 필드: `import_shipment_id` (144, 152행), `cost_type` (145, 153행), `amount_krw` (146, 154행), `allocation_method` (147, 155행), `created_at` (156행)
- **`parties`** (`src/server/resources/domains/core_party_item.ts:18`)
  - 사용 필드: `id`, `name`, `code` (공급업체/거래처 명칭 매핑용)

---

## 3. 자원 보강 필요 표

| 자원 | 누락/필요 필드 및 기능 | 옛 사용처 파일:줄 |
|---|---|---|
| `import-shipments` | `tracking_no` (B/L 또는 화물 추적 번호) | `src/components/trade/imports/ImportShipmentTab.tsx:49` |
| `import-shipments` | `pol` (선적항, Port of Loading) | `src/components/trade/imports/ImportShipmentTab.tsx:55` |
| `import-shipments` | `pod` (도착항, Port of Discharge) | `src/components/trade/imports/ImportShipmentTab.tsx:57` |
| `import-shipments` | `forwarder_id` (포워더 운송사 ID) | `src/components/trade/imports/ImportShipmentTab.tsx:61` |
| `import-shipments` | `customs_broker_id` (관세사 ID) | `src/components/trade/imports/ImportShipmentTab.tsx:63` |
| `import-shipments` | `currency` / `exchange_rate` (수입 결제 통화 및 기준 환율) | `src/components/trade/imports/ImportSettlementTab.tsx:32` |
| `trade-documents` | 파일 업로드 및 AI OCR 필드 자동 추출 엔진 API | `src/components/trade/TradeUpload.tsx:25`, `useTradeUpload.ts:19` |
| `trade-documents` | 단건 상세 필드 리뷰, 수정 및 컨펌 API (`/api/trade/documents/:id/fields`) | `src/components/trade/useTradeDoc.ts:32-35` |
| `trade-documents` | 신용장(L/C) 조건 대조 및 심사 분석 엔진 (`/api/trade/documents/:id/lc-check`) | `src/components/trade/useTradeDocPanels.ts:30-31` |
| `landed-cost-allocations` | 서버단 입고 원가 배부 계산 실행 트리거 (`POST /api/trade/imports/:id/allocate-landed-costs`) | `src/components/trade/imports/ImportCostsAndLandedTab.tsx:47` |

---

## 4. 호출부 전수 목록 (`grep -rn "from '@/components/trade" src/`)

```text
src/app/[lang]/orders/imports/page.tsx:6:import { useImportShipments } from '@/components/trade/imports/useImportShipments';
src/app/[lang]/orders/imports/page.tsx:7:import ImportShipmentList from '@/components/trade/imports/ImportShipmentList';
src/app/[lang]/orders/imports/page.tsx:8:import ImportDetailView from '@/components/trade/imports/ImportDetailView';
src/app/[lang]/orders/imports/page.tsx:9:import ImportCreateModal from '@/components/trade/imports/ImportCreateModal';
src/app/[lang]/orders/imports/page.tsx:10:import TradeV2Provider from '@/components/trade/TradeV2Provider';
src/app/[lang]/orders/trade-docs/[id]/page.tsx:9:import { deriveAccess } from '@/components/trade/tradeDocList.logic';
src/app/[lang]/orders/trade-docs/[id]/page.tsx:10:import { useTradeDoc } from '@/components/trade/useTradeDoc';
src/app/[lang]/orders/trade-docs/[id]/page.tsx:11:import TradeV2Provider from '@/components/trade/TradeV2Provider';
src/app/[lang]/orders/trade-docs/lc/page.tsx:8:import { deriveAccess } from '@/components/trade/tradeDocList.logic';
src/app/[lang]/orders/trade-docs/lc/page.tsx:9:import { useLcRegistry } from '@/components/trade/useLcRegistry';
src/app/[lang]/orders/trade-docs/lc/page.tsx:10:import { deletedText, lcErrorText } from '@/components/trade/lcRequests';
src/app/[lang]/orders/trade-docs/lc/page.tsx:11:import type { LcRow } from '@/components/trade/lcForm.logic';
src/app/[lang]/orders/trade-docs/lc/page.tsx:12:import LcList from '@/components/trade/LcList';
src/app/[lang]/orders/trade-docs/lc/page.tsx:13:import LcForm from '@/components/trade/LcForm';
src/app/[lang]/orders/trade-docs/lc/page.tsx:14:import TradeV2Provider from '@/components/trade/TradeV2Provider';
src/app/[lang]/orders/trade-docs/page.tsx:8:import { deriveAccess } from '@/components/trade/tradeDocList.logic';
src/app/[lang]/orders/trade-docs/page.tsx:9:import { useTradeDocList } from '@/components/trade/useTradeDocList';
src/app/[lang]/orders/trade-docs/page.tsx:10:import { useTradeUpload } from '@/components/trade/useTradeUpload';
src/app/[lang]/orders/trade-docs/page.tsx:11:import TradeDocList from '@/components/trade/TradeDocList';
src/app/[lang]/orders/trade-docs/page.tsx:12:import TradeUpload from '@/components/trade/TradeUpload';
src/app/[lang]/orders/trade-docs/page.tsx:13:import TradeV2Provider from '@/components/trade/TradeV2Provider';
```
*외부 호출부 점검*: 대상 화면 외 타 도메인에서의 호출은 0건으로 외부 인터페이스 영향 없음.

---

## 5. 레거시 호출 잔재 검증

```bash
git grep -En "@/lib/firebase|from 'firebase|apiFetch\(|fetch\('/api/" -- src/components/trade "src/app/[lang]/orders/imports" "src/app/[lang]/orders/trade-docs"
```
- **출력 결과**: 0건 (exit code 1) — 레거시 호출 완전 제거 확인.

---

## 6. 검증 명령 실행 결과 (모두 포그라운드 수행)

| 명령 | 결과 (Exit Code) | 세부 내용 |
|---|---|---|
| `npx tsc --noEmit -p .` | **0** | TypeScript 컴파일 오류 0건 |
| `npx vitest run -c vitest.ui.config.mts` | **0** | 13개 테스트 파일 (총 61개 테스트) 전체 통과 |
| `node scripts/harness/line-guard.mjs` | **0** | 200줄 초과 파일 개수: 0개 (PASS) |
| `npx eslint src/components/trade "src/app/[lang]/orders/imports" "src/app/[lang]/orders/trade-docs" --ext .ts,.tsx --max-warnings=0` | **0** | ESLint 오류 및 경고 0건 |
| `! grep -rnE "0{8}-0{4}-0{4}\|\\|\\| *[01]\\b\|Number\\([^)]*amount\|catch\\(\\(\\) *=> *null" src/components/trade "src/app/[lang]/orders/imports" "src/app/[lang]/orders/trade-docs" --include=*.ts --include=*.tsx --exclude-dir=__tests__` | **0** | 금지 패턴(가짜 UUID·\|\| 0·\|\| 1·Number(…amount)·catch(()=>null)) 0건 통과 |

---

## 7. 3차 검수 조건부 수정 사항 요약
1. **금액 문자열 전송 (A)**: `tradeV2.schemas.ts`의 `landedCostInput.amount_krw`를 숫자 변환 없이 정수 문자열 그대로 유지. `useLcRegistry.ts` 및 `lcRequests.ts`에서 `Number(amount) || 0` 제거 및 빈 값 제출 차단.
2. **거래처/통화/문서유형 기본값 제거 (B)**: `lcRequests.ts`의 가짜 UUID party_id 폴백 및 `'USD'` 기본값 제거. `tradeDocList.logic.ts`의 `'AUTO'` 기본값 제거 및 사용자 필수 선택 적용.
3. **UI 시험 보강 (C)**: 부대비용 및 신용장 등록 폼에서 필수 값 누락 시 버튼 비활성화 검증 및 요청 본문 문자열 금액 단언 추가.
