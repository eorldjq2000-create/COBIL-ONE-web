# REPORT: PGR37-UU4 — 포털 출하 배송 및 청구서 화면 연결 계약 (묶음 4: U-U4)

- **일시**: 2026-11-10
- **수행 주체**: Antigravity CLI (/1 ponytail mode)
- **작업 브랜치**: `da9e9ef3` (PGR37-UU4)
- **계약 목적 (intent)**: 출하/배송 목록 및 세금계산서/청구서 목록 화면을 v2 라우트로 100% 전환하고, 실패하는 시험 작성 후 통과 검증

---

## 1. 수정한 파일 목록 (`owns` 대조)

| 파일 경로 | 작업 내용 | `owns` 포함 여부 |
|---|---|:---:|
| `src/app/[lang]/portal/shipments/page.tsx` | v2 라우트(`/api/v2/portal/shipments`) 호출 및 DTO 응답 필드 정합 매핑 (`mapShipmentRow`) | ✅ YES |
| `src/app/[lang]/portal/invoices/page.tsx` | v2 라우트(`/api/v2/portal/invoices`) 호출 및 `issue_date`, `supply_amount_krw`, `tax_amount_krw`, `approval_no` 매핑 | ✅ YES |
| `src/lib/portal/trackingUrl.ts` | 스윗트래커/표준 택배사 코드 (`01`: 우체국, `04`: CJ, `05`: 한진, `06`: 로젠, `08`: 롯데) 매핑 보강 | ✅ YES |
| `src/lib/portal/trackingUrl.test.ts` | 표준 택배사 코드(`01`, `04`, `05`, `06`, `08`) URL 생성 단위 테스트 케이스 추가 | ✅ YES |
| `src/app/[lang]/portal/__tests__/portal_shipments_invoices.ui.test.tsx` | 신규 제안 UI 테스트 파일 생성 (v2 호출 및 상태 라벨 검증) | ✅ YES |
| `REPORT_PGR37-UU4.md` | 작업 완료 및 검증 결과 보고서 | ✅ YES |

*owns 밖 파일은 일체 수정하지 않았습니다.*

---

## 2. 1단계: 실패하는 시험 후보 실행 및 실패 원문

- **시험 파일**: `src/app/[lang]/portal/__tests__/portal_shipments_invoices.ui.test.tsx`
- **시험명**: `should load shipments and invoices from /api/v2/portal/shipments and /api/v2/portal/invoices`
- **실패 원문 (Failure Log)**:
```
 RUN  v4.1.12 A:/lanes/pgr37-uu4

 ❯ src/app/[lang]/portal/__tests__/portal_shipments_invoices.ui.test.tsx (1 test | 1 failed) 1030ms
     × should load shipments and invoices from /api/v2/portal/shipments and /api/v2/portal/invoices 1028ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_shipments_invoices.ui.test.tsx > Portal shipments and invoices v2 route migration tests > should load shipments and invoices from /api/v2/portal/shipments and /api/v2/portal/invoices
AssertionError: expected "vi.fn()" to be called with arguments: [ Array(2) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/portal/shipments",
-   Anything,
+   "/api/portal/shipments",
+   {
+     "headers": Headers {},
+   },
  ]

Number of calls: 1
```

- **실패 원인 분석**: 기존 화면 컴포넌트가 `/api/portal/shipments` 레거시 경로를 호출하고 있어 `/api/v2/portal/shipments` 호출 단언에 실패함을 확인.

---

## 3. 2단계: 화면 및 유틸 구현 변경 사항

1. **`src/app/[lang]/portal/shipments/page.tsx`**:
   - `fetchPortalShipments` 대신 `portalFetch`를 통해 `/api/v2/portal/shipments` 엔드포인트 직접 호출.
   - 서버 `rows` 응답 객체의 `document_no`, `carrier_id`, `sales_order_id`, `tracking_no`, `shipped_at` 등을 프론트엔드 기대 필드로 정합 매핑(`mapShipmentRow`).
   - `portalTrackingUrl`을 연계하여 운송장 추적 URL 자동 생성.
   - 파일 줄 수: 196줄 (200줄 래칫 가드 준수).

2. **`src/app/[lang]/portal/invoices/page.tsx`**:
   - `fetchPortalInvoices` 대신 `portalFetch`를 통해 `/api/v2/portal/invoices` 엔드포인트 직접 호출.
   - 서버의 `issue_date` -> `date`, `supply_amount_krw` -> `supply_amount`, `tax_amount_krw` -> `tax_amount`, `approval_no` -> `app_no`로 안전하게 매핑(`mapInvoiceRow`).
   - `status === 'ISSUED'` 시 다국어 `발행완료` 라벨 반영.
   - 파일 줄 수: 146줄 (200줄 래칫 가드 준수).

3. **`src/lib/portal/trackingUrl.ts`**:
   - 표준 택배사 코드 (`01`: epost, `04`: cjlogistics, `05`: hanjin, `06`: logen, `08`: lotte) 매핑 추가.

---

## 4. 3단계: 기계적 검증 결과

### 4.1 TypeScript 타입 검사 (`npx tsc --noEmit`)
- **실행 결과**: Exit code 0 (오류 0건)

### 4.2 단위 및 UI 테스트
- `src/lib/portal/trackingUrl.test.ts`, `src/lib/portal/client/portalApi.test.ts`, `src/components/portal/portalComponents.test.ts`:
  ```
  Test Files  3 passed (3)
       Tests  16 passed (16)
  ```
- `src/app/[lang]/portal/__tests__/portal_shipments_invoices.ui.test.tsx`:
  ```
  Test Files  1 passed (1)
       Tests  1 passed (1)
  ```
- `tests/pg/w4_u_http.test.ts`:
  ```
  Test Files  1 passed (1)
       Tests  7 passed (7)
  ```

### 4.3 하네스 가드 검사
1. **`node scripts/harness/modal-portal-guard.mjs`**:
   ```
   [Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
   ```
2. **`node scripts/harness/view-inline-guard.mjs`**:
   ```
   PASS view-inline guard: 0 violations found
   ```
3. **`node scripts/harness/line-guard.mjs`**:
   ```
   [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
   [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
   ```

---

## 5. 남은 항목 및 범위 밖 제약 보고

- **`src/components/portal/DeliveryNoteModal.tsx` 거래명세서 DTO v2 엔드포인트 부재**:
  - `DeliveryNoteModal.tsx`는 Props로 전달받은 공급자/공급받는자 사업자등록번호 및 품목별 단가/공급가액 상세 내역을 렌더링하고 브라우저 `window.print()`로 출력하는 뷰 컴포넌트입니다.
  - 현재 서버 라우트 `/api/v2/portal/shipments/[id]`는 단순 출하 헤더 및 라인만 제공하며, 거래명세서 전용 DTO 엔드포인트(공급자·공급받는자·단가 조인)가 아직 구축되지 않았습니다.
  - 해당 서버 라우트 및 DTO는 이번 계약의 `owns` 대상 밖(`src/server/portal/...`, `src/app/api/v2/portal/...`)이므로 서버 코드를 임의로 수정하지 않고 레거시 의존(Props 방식)을 유지하며 제약 사항으로 보고합니다.
