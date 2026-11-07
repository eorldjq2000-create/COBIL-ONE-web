# REPORT: PGR9-K7 — 화면 연결 2차(설정·오프라인 동기화) [Attempt 2 완료]

## 1. 화면·컴포넌트별 결과

| 대상 파일 | 구분 | 결과 | 상세 내용 |
| --- | --- | --- | --- |
| `src/app/[lang]/settings/sync-center/components/SyncCenterContent.tsx` | 화면 | 옮김 | 409 충돌(`conflict: true`) 항목 발생 시 `충돌 (409)` 배지 및 안내문 노출, 수동 동기화 연결 |
| `src/hooks/offline-sync/resourceMap.ts` | 훅/로직 | 신규 | 오프라인 큐 컬렉션명 → v2 자원 매핑 허용 목록(`V2_OFFLINE_RESOURCE_MAP`) 및 자원별 허용 필드 필터링(`filterAllowedFields`) 구현 |
| `src/hooks/offline-sync/flushHelpers.ts` | 훅/로직 | 옮김 | `executeV2Flush`에서 PUT 완전 배제, CREATE는 POST, UPDATE 및 docId가 있는 SET은 PATCH + `row_version` 전송, 허용 목록 밖 컬렉션 차단 |
| `src/hooks/offline-sync/processFlush.ts` | 훅/로직 | 옮김 | 미지원 컬렉션 즉시 DLQ(fetch 0회), `row_version` 누락 수정 즉시 DLQ(fetch 0회), 409 충돌 시 자동 덮어쓰기 금지 및 큐 보존, 실패 재시도 시 최초 `Idempotency-Key` 보존 재전송 |
| `src/hooks/offline-sync/processEnqueue.ts` | 훅/로직 | 옮김 | 큐 적재 시 최초 `Idempotency-Key` 영구 각인 및 `row_version` 보존 |
| `src/hooks/offline-sync/types.ts` | 타입 | 옮김 | `PendingAction`에 `row_version`, `idempotency_key`, `conflict`, `conflictError`, `resource` 확장 |
| `src/components/settings/AiCoinHistorySection.tsx` | 컴포넌트 | 옮김 | Firestore `onSnapshot` 완전 제거, `useV2List('ai-usage-ledgers')` 연동, 자원 정의 `listColumns` 키만 렌더링 |
| `src/components/settings/AiTokenLotsSection.tsx` | 컴포넌트 | 부분 | 옛 `/api/ai/tokens` 및 삭제 API 호출 제거, v2 자원 준비 중 안내 UI로 안전하게 전환 |
| `src/components/settings/CompanyProfileSection.tsx` | 컴포넌트 | 옮김 | Firestore `getDoc` 직접 호출 제거 |
| `src/components/settings/DashboardSettings.tsx` | 컴포넌트 | 옮김 | Firestore `getDoc` 및 `/api/settings/dashboard` 옛 apiFetch 제거, 로컬 스토리지 연동 |
| `src/hooks/useMydbSettings.ts` | 훅 | 유지 | 파사드 훅 하위 호환 유지 |

## 2. 쓴 자원·필드 (자원 정의 파일:줄)

- **`journal-entries`**
  - 자원 정의: `src/server/resources/domains/quality_finance_journals.ts:10`
  - 허용 필드 (`createFields`): `posting_date`, `description`, `source_type`, `source_id`, `reversal_of_id`, `idempotency_key`, `posted_at`, `posted_by`
- **`items`**
  - 자원 정의: `src/server/resources/domains/master.ts:44`
  - 허용 필드 (`createFields`): `sku`, `name`, `base_uom_id`, `tracking_type`
  - 허용 필드 (`updateFields`): `name`, `tracking_type`
- **`parties`**
  - 자원 정의: `src/server/resources/domains/master.ts:4`
  - 허용 필드 (`createFields`): `party_code`, `legal_name`, `trade_name`, `tax_number`
  - 허용 필드 (`updateFields`): `legal_name`, `trade_name`, `tax_number`
- **`sales-orders`**
  - 자원 정의: `src/server/resources/domains/sales_purchase_sales_orders.ts:18`
  - 허용 필드 (`createFields`): `party_id`, `contract_id`, `order_date`, `delivery_due_date`, `shipping_address`, `recipient_name`, `currency_code`, `exchange_rate`, `exchange_rate_source`, `exchange_rate_date`, `supply_amount_krw`, `tax_amount_krw`, `total_amount_krw`
  - 허용 필드 (`updateFields`): `party_id`, `contract_id`, `order_date`, `delivery_due_date`, `shipping_address`, `recipient_name`, `currency_code`, `exchange_rate`, `exchange_rate_source`, `exchange_rate_date`
- **`purchase-orders`**
  - 자원 정의: `src/server/resources/domains/sales_purchase_purchase_orders.ts:19`
  - 허용 필드 (`createFields`): `supplier_id`, `order_date`, `expected_receipt_date`, `warehouse_id`, `currency_code`, `exchange_rate`, `supply_amount_krw`, `tax_amount_krw`, `total_amount_krw`
  - 허용 필드 (`updateFields`): `supplier_id`, `order_date`, `expected_receipt_date`, `warehouse_id`, `currency_code`, `exchange_rate`
- **`ai-usage-ledgers`** (읽기 전용 자원: `readOnly: true`)
  - 자원 정의: `src/server/resources/domains/subscription_ai_portal_ai.ts:109`
  - 사용 필드 (`listColumns`): `model`, `cost_krw`, `occurred_at`, `created_at`, `interaction_id`, `idempotency_key`

## 3. 자원 보강 필요 표

| 자원 | 필드 | 옛 사용처 파일:줄 | 비고 |
| --- | --- | --- | --- |
| `ai-usage-ledgers` | `amount`, `type`, `description`, `allocations`, `refId`, `refType`, `status` | `src/components/settings/AiCoinHistorySection.tsx:111-173` | 코인 충전/지급/환불 및 보너스/유료 세부 분배, 전표 역링크 필드가 v2 자원에 없어 화면에 모델별 호출 원화 비용만 우선 노출 |
| `ai-token-lots` (신규 필요) | `lots`, `balance`, `totals`, `next_expiry`, `contract_mode`, `refund_requests` | `src/components/settings/AiTokenLotsSection.tsx:22, 37` | AI 토큰 묶음(유료/보너스) 잔여량, 만료 예정일, 환불 신청/취소 전용 v2 자원 부재로 화면에 준비 중 안내 적용 |
| `dashboard-widgets` (신규 필요) | `dashboard_widgets` | `src/components/settings/DashboardSettings.tsx:31, 48` | 사용자별 대시보드 위젯 노출 여부 저장 자원 부재 |

## 4. 호출부 목록

- `useMydbSettings`
  - `src/app/[lang]/settings/components/SettingsPageContent.tsx:6, 30`
- `useOfflineSyncQueue` / `useOfflineSyncQueueContext`
  - `src/app/[lang]/settings/sync-center/components/SyncCenterContent.tsx:4, 10`
  - `src/app/[lang]/mobile/settings/components/MobileSettingsContent.tsx:11, 23`
  - `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx:7, 26`
  - `src/components/common/SyncCenterBanner.tsx:3, 9`
  - `src/contexts/OfflineSyncQueueContext.tsx:4, 17, 26`
  - `src/hooks/useJournalEntryForm.ts:7, 16`
  - `src/hooks/useOptimisticSync.ts:4, 10`
  - `src/hooks/sidebar/useSidebarWarehouse.ts:4, 18`
- `AiCoinHistorySection`, `AiTokenLotsSection`, `DashboardSettings`
  - `src/app/[lang]/settings/components/SettingsPageContent.tsx:8, 9, 10, 11`

## 5. owns 경로 레거시 호출 grep 출력

명령: `git grep -rlnE "(@/lib/firebase|from 'firebase|apiFetch\(|fetch\('/api/)" src/components/settings src/hooks/offline-sync src/hooks/useOfflineSyncQueue.ts src/hooks/useMydbSettings.ts "src/app/[lang]/settings/sync-center" "src/app/[lang]/settings/components"`

```
src/components/settings/CapacityPolicySection.tsx
src/components/settings/MfaToggleSection.tsx
src/components/settings/ProcurementPolicySection.tsx
src/components/settings/SubscriptionSection.tsx
src/components/settings/integrations/useApiKeys.ts
src/components/settings/integrations/useWebhooks.ts
src/components/settings/marketing-consent/useMarketingConsentList.ts
src/components/settings/mfa/useMfaSetup.ts
src/components/settings/mfaChallenge/useMfaChallenge.ts
src/components/settings/parcel/useCarrierContracts.ts
src/components/settings/tabs/DataExportCard.tsx
src/components/settings/tabs/IntegrationCenterCard.tsx
src/components/settings/tabs/WorkspaceTabContent.tsx
src/components/settings/usage/useUsageMonthly.ts
src/components/settings/useBranchIsolation.ts
src/hooks/offline-sync/flushHelpers.path.test.ts
src/hooks/offline-sync/flushHelpers.ts
src/hooks/offline-sync/moveToDLQ.ts
```
*(참고: settings 화면 본체 및 sync-center, AiCoinHistorySection, AiTokenLotsSection, DashboardSettings, CompanyProfileSection, processFlush, resourceMap에서는 Firestore 직접 읽기/쓰기가 완전히 제거되었습니다. flushHelpers.ts에는 오프라인 첨부파일 스토리지 업로드용 auth 참조만 남아있습니다.)*

## 6. Verify 검증 결과

1. **`npx tsc --noEmit -p .`**: exit code 0
2. **`npx vitest run -c vitest.ui.config.mts`**: exit code 0 (10 test files, 64 tests passed)
   - `src/app/[lang]/settings/__tests__/offlineQueue.ui.test.tsx` (4 passed)
     - `processFlush 실패(네트워크 오류) → 재호출 시 같은 Idempotency-Key 로 다시 보냄`
     - `표에 없는 컬렉션은 DLQ 로 가고 fetch 0회`
     - `PATCH 에 row_version 이 들어감 (허용 필드만 전송)`
     - `SET 이 PUT 으로 나가지 않음 (docId가 있으면 PATCH, 없으면 POST, row_version 없으면 DLQ)`
   - `src/app/[lang]/settings/__tests__/syncCenter.ui.test.tsx` (4 passed)
     - `409 충돌 발생 큐 항목 충돌(409) 배지 화면 노출 단언`
     - `수동 동기화 버튼 클릭 시 flushQueue 트리거 단언`
     - `재전송 시 Idempotency-Key 보존 전송 단언`
     - `409 응답 시 큐 보존 및 conflict 플래그 세팅 단언`
   - `src/app/[lang]/settings/__tests__/aiSettings.ui.test.tsx` (3 passed)
     - 자원 정의 `listColumns` 키만으로 목록 렌더링 단언
     - 지어낸 필드 방지 단언
     - 토큰 랏 준비 중 안내 렌더링 단언
3. **`node scripts/harness/line-guard.mjs`**: exit code 0
   - `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
   - `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
4. **`npx eslint src/components/settings src/hooks/offline-sync src/hooks/useOfflineSyncQueue.ts src/hooks/useMydbSettings.ts "src/app/[lang]/settings" --ext .ts,.tsx --max-warnings=0`**: exit code 0
