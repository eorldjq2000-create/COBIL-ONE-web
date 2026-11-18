# PGR97C-AUTH-ORDERS 검증 및 작업 보고서

## 1. 개요 및 변경 목적
구매·영업·SCM 8개 파일에서 v2 API를 호출할 때 전역 `fetch`를 직접 사용하여 Supabase `Authorization: Bearer <token>` 헤더가 누락되어 401 Unauthorized 오류가 발생하는 문제를 해결하였습니다.
지정된 14줄의 v2 API 호출부를 PGR96 공통 함수 `v2AuthFetch`로 교체하고, `useRequisitions.ts`의 구매요청 등록 레거시 Firestore 폴백(`/api/trade/purchase-requests`)을 제거하여 v2 단일 원장 정합성을 확보했습니다.

---

## 2. §0 실패하는 테스트 선행 검증 (TDD Red -> Green)

### 대상 파일
- `src/app/[lang]/orders/request/components/useRequisitions.auth.test.ts` (신규 작성)

### 실패 시점 실행 요약 (§1 적용 전)
```
 RUN  v4.1.12 A:/lanes/pgr97c-authorders

 ❯ src/app/[lang]/orders/request/components/useRequisitions.auth.test.ts (4 tests | 3 failed) 25ms
     × R1: fetchRequisitionsApi attaches Bearer token and company-id 22ms
     × R2: submitRequisitionApi attaches Bearer token, method, and body 1ms
     × R3: cancelRequisitionApi attaches Bearer token 1ms
     ✓ R4: fetchRequisitionsApi without session has no Authorization and keeps x-company-id

- R1: AssertionError: expected null to be 'Bearer tok-req'
- R2: AssertionError: expected null to be 'Bearer tok-req'
- R3: AssertionError: expected null to be 'Bearer tok-req'
- R4: Passed (세션 없을 시 Authorization null 유지)
```

### 성공 시점 실행 요약 (§1 적용 후)
```
 RUN  v4.1.12 A:/lanes/pgr97c-authorders

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  783ms
```

---

## 3. §1 파일별 `v2AuthFetch` 교체 내역 및 개수

지정된 8개 파일의 v2 호출 14줄을 `v2AuthFetch`로 교체하였으며, 옛 레거시 경로 fetch는 변경 없이 보존하였습니다.

| 파일 경로 | 교체 줄 위치 | `v2AuthFetch(` 호출 수 |
|---|---|---|
| `src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx` | :37, :78 | 2개 |
| `src/app/[lang]/orders/purchase-orders/components/PriceContractsPanel.tsx` | :34, :80 | 2개 |
| `src/app/[lang]/orders/request/components/useRequisitions.ts` | :19, :28, :41, :98 | 4개 |
| `src/components/sales/frames/crm/CrmCustomerModal.tsx` | :70 | 1개 |
| `src/components/sales/frames/crm/CrmLeadModal.tsx` | :56 | 1개 |
| `src/components/sales/report/useSalesReport.ts` | :35 | 1개 |
| `src/components/SCM/table/PurchaseOrderTrackingModal.tsx` | :30 | 1개 |
| `src/hooks/purchaseOrders/useUnreceivedReport.ts` | :32, :36 | 2개 |
| **합계** | | **14개** |

---

## 4. §2 구매요청 등록 옛 폴백 제거 (`useRequisitions.ts`)

### 변경 전 코드
```ts
      const res = await fetch('/api/v2/d/purchase-requisitions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          ...(appUser?.company_code ? { 'x-company-id': appUser.company_code } : {}),
        },
        body: JSON.stringify(v2Payload),
      });

      if (!res.ok && (res.status === 404 || res.status === 503)) {
        const fallbackRes = await fetch('/api/trade/purchase-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify(payload),
        });
        if (!fallbackRes.ok) {
          const errJson = await fallbackRes.json().catch(() => ({}));
          throw new Error(errJson.error || '구매요청서 등록에 실패했습니다.');
        }
      } else if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 등록에 실패했습니다.');
      }
      toast.success('구매요청서가 등록되었습니다.');
      await fetchRequisitions();
      return true;
```

### 변경 후 코드
```ts
      const res = await v2AuthFetch('/api/v2/d/purchase-requisitions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
          ...(appUser?.company_code ? { 'x-company-id': appUser.company_code } : {}),
        },
        body: JSON.stringify(v2Payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error?.message || errJson.error || '구매요청서 등록에 실패했습니다.');
      }
      toast.success('구매요청서가 등록되었습니다.');
      await fetchRequisitions();
      return true;
```

---

## 5. Verify 검증 결과 전수 통과

| 순번 | 검증 명령 | 종료 코드 | 결과 요약 |
|---|---|---|---|
| 1 | `npx tsc --noEmit -p .` | 0 | 타입 오류 0건 |
| 2 | `npx vitest run src/app/[lang]/orders/request/components/useRequisitions.auth.test.ts` | 0 | 4 tests passed |
| 3 | `npx vitest run -c vitest.ui.config.mts --passWithNoTests src/app/[lang]/orders src/components/sales src/components/SCM` | 0 | 20 test files passed, 39 tests passed |
| 4 | `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 0개 (PASS) |
| 5 | `node scripts/harness/firebase-ratchet.mjs` | 0 | 833 <= 902 (PASS) |
| 6 | `node scripts/harness/direct-fetch-ratchet.mjs` | 0 | 112 <= 129 (PASS) |
| 7 | `node scripts/harness/view-inline-guard.mjs` | 0 | 0 violations (PASS) |
| 8 | `node scripts/harness/modal-portal-guard.mjs` | 0 | 0 unportaled (PASS) |
| 9 | `npm run lint` | 0 | errors=0 warnings=220 (PASS) |
