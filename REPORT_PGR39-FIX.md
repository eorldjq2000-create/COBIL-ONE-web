# REPORT_PGR39-FIX

## 1. 개요 및 할 일별 변경 내역

### 할 일 1: `src/lib/v2/__tests__` 시험 실행 설정 및 중복 임포트 정리
- **`vitest.ui.config.mts`**:
  - `include` 배열에 `'src/lib/v2/**/*.ui.test.tsx'` 한 줄 추가.
- **`src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx`**:
  - 37줄 `import '@/lib/v2/__tests__/idem_b4.ui.test';` 제거 (설정에서 직접 잡으므로 중복 실행 제거).

### 할 일 2: 시험 목에 맞춘 대체 경로 제거 (PGR38-ID3)
운영에서 v2 세션이 없을 때 옛 클라이언트로 재요청하여 v2 인증 경계를 우회하던 9곳의 대체 경로(`includes("getAccessSession")`)를 완전히 제거하고 순수 `v2Fetch` 호출로 단일화함.
- **`src/hooks/sales/useSalesOrderActions.ts`**:
  - 47-56줄 부근: `handleCreateSalesOrder` 내 `try/catch` fallback 제거 후 `await v2Fetch(path, { method, branchId: form.branch_id || undefined, headers, body });` 한 줄로 수정
  - 74-84줄 부근: `handleDeleteSalesOrder` 내 `cancelIdemRef` 관련 fallback 제거 후 `await v2Fetch(path, { method, headers, body });` 한 줄로 수정
- **`src/hooks/sales/useSalesReturns.ts`**:
  - 70-74줄: `useSubmitSalesReturn` 내 미사용 `apiFetch` 변수 제거
  - 97-108줄 부근: 안쪽 `try/catch` 및 fallback 제거 후 `const data = await v2Fetch<SubmitSalesReturnResponse>(path, { method, headers, body });` 로 수정
- **`src/hooks/usePurchaseOrders.ts`**:
  - 90-100줄 부근: `createPO` 내 `v2Fetch` fallback 제거
  - 112-122줄 부근: `sendApproval` 내 `v2Fetch` fallback 제거
- **`src/hooks/usePurchaseOrders.parts.ts`**:
  - 42-60줄 부근: `requestClosePO` 내 close 엔드포인트 fallback 제거
  - 65-80줄 부근: `requestClosePO` 내 cancel 엔드포인트 fallback 제거
  - 110-130줄 부근: `requestMarkPOPaid` 내 matches 엔드포인트 fallback 제거
- **`src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts`**:
  - 156-163줄 부근: `handleSubmit` 내 `try/catch` fallback 제거 후 `await v2Fetch(path, { method, companyId: companyId || undefined, headers, body: bodyStr });` 한 줄로 수정

### 할 일 3: 시험의 v2Fetch 목 및 기존 검증
- 할 일 2 적용 후 관련 테스트 파일 재검증:
  - `src/lib/v2/__tests__/idem_b3.ui.test.tsx`: 3 passed
  - `src/hooks/approval-dashboard/approvalActions.test.ts`: passed
  - `src/hooks/useOrdersBranchScope.test.ts`: passed
  - 기존 테스트가 전역 fetch stub 및 테스트 인증 프로바이더를 통해 v2Fetch와 이미 정합하여 별도 기대값 변경 없이 100% PASS 확인.

### 할 일 4: 포털 출고 목록 응답 모양 보정 (PGR37-UU2)
- **`src/app/[lang]/portal/page.tsx`**:
  - 36-45줄: `fetchV2PortalShipments` 에서 `data.shipments || data.rows || []` 대체 경로 제거.
  - 서버 실제 응답 `data.rows` 를 `PortalShipmentSummaryView` 로 매핑 (`document_no` -> `shipment_no`, `shipped_at` -> `created_at`, `carrier_name`='', `tracking_no` -> `tracking_number`, `delivered_at` 매핑). `data.rows` 가 배열이 아니면 빈 배열 반환.
  - 파일 라인 수 197줄로 200줄 기준 준수.
- **`src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx`**:
  - 99-110줄, 150-160줄: 가짜 응답을 서버 실제 모양 `{ rows: [{ id, document_no, sales_order_id: null, carrier_id: null, tracking_no, shipped_at, delivered_at: null, status }], total: 1 }` 으로 수정.
  - 신규 테스트 추가: 가짜 응답이 옛 모양(`{ shipments: [...] }`)일 경우 `data.rows` 가 없어 출고 목록 항목이 0개(`최근 출하 내역이 없습니다.`)로 렌더링됨을 단언하여 대체 경로 제거 검증.

---

## 2. `git grep -n 'includes("getAccessSession")' -- src` 출력

```
(출력 없음 - 0건 일치, exit code 1)
```

대체 경로 9곳 모두 완전 제거 완료됨.

---

## 3. 할 일 1·3 테스트 실행 건수

| 시험 스위트 | 테스트 파일 | 통과 건수 | 실패 건수 |
|---|---|---|---|
| `npx vitest run -c vitest.ui.config.mts src/lib/v2/__tests__` | 6개 파일 (idem_b1, b2, b3, b4, b6, b7)* | 18건 | 0건 |
| `npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx` | 1개 파일 | 3건 | 0건 |
| `npx vitest run -c vitest.ui.config.mts src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx` | 1개 파일 | 3건 | 0건 |
| `npx vitest run src/hooks/approval-dashboard/approvalActions.test.ts src/hooks/useOrdersBranchScope.test.ts` | 2개 파일 | 16건 | 0건 |

*\*참고: `idem_b5.ui.test.tsx`는 미병합된 `rebuild/pgr38-id5` 브랜치 소속 파일로 본 레인(`rebuild/pgr39-fix`)에는 애초에 커밋되어 있지 않음. 존재하는 6개 파일 18개 테스트 전체 통과 확인.*

---

## 4. Verify 및 포그라운드 명령 Exit Code

| 명령 | Exit Code | 결과 요약 |
|---|---|---|
| `npx tsc --noEmit` | **0** | TypeScript 컴파일 오류 0건 |
| `node scripts/harness/modal-portal-guard.mjs` | **0** | PASS (0 unportaled modal elements) |
| `node scripts/harness/view-inline-guard.mjs` | **0** | PASS (0 violations) |
| `npx vitest run -c vitest.ui.config.mts src/lib/v2/__tests__` | **0** | 6 passed (18 tests) |
| `npx vitest run -c vitest.ui.config.mts src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx` | **0** | 1 passed (3 tests) |
| `npx vitest run -c vitest.ui.config.mts src/components/approval/__tests__/w4ApprovalDelegations.ui.test.tsx` | **0** | 1 passed (3 tests) |
| `npx vitest run src/hooks/approval-dashboard/approvalActions.test.ts src/hooks/useOrdersBranchScope.test.ts` | **0** | 2 passed (16 tests) |
