# REPORT: PGR98-SALESORDERS — 판매주문 훅 Firestore → v2 전환

## 1. 개요 및 의도 (Intent)
- 판매주문 화면 훅(`src/hooks/useSalesOrders.ts`)이 회사 코드가 있을 때 Firestore `Companies/{cc}/SalesOrders`를 구독하고 v2 조회를 건너뛰던 레거시 경로를 제거.
- Firestore 구독을 완전히 삭제하고, v2 `sales-orders` 및 `parties` 목록 조회와 `useV2Realtime` 실시간 동기화로 전환.
- v2 상태(DRAFT, APPROVED, PARTIALLY_FULFILLED, FULFILLED, CANCELLED)를 화면 규격(PENDING, SHIPPED, CANCELLED)에 맞추는 `mapV2SalesOrderStatus` 및 `mapV2SalesOrderRow` 매핑 적용.

---

## 2. §0 사전 검증 실패 출력 요약 (TDD Red)
새 테스트 파일 `src/app/[lang]/orders/sales-orders/__tests__/salesOrdersV2.ui.test.tsx` 작성 후 수정 전 실행 결과:
```
 FAIL  src/app/[lang]/orders/sales-orders/__tests__/salesOrdersV2.ui.test.tsx (8 tests | 8 failed)
  × S1: 첫 로드에 v2List 가 정확히 두 번(sales-orders, parties) 호출되고 onSnapshot 은 0번 (loading 유지로 timeout)
  × S2: salesOrders 와 clients 매핑 결과 검증 (loading 유지로 timeout)
  × S3: mapV2SalesOrderStatus 표 검사 (TypeError: mapV2SalesOrderStatus is not a function)
  × S4: company_code 가 null 이면 v2List 0번 호출 및 loading false (expected 0 times, but got 2 times)
  × S5: useV2Realtime 콜백 호출 시 sales-orders 재조회 (loading 유지로 timeout)
  × S6: sales-orders 응답 50행이면 hasMore true 및 loadMore 호출 검증 (loading 유지로 timeout)
  × S7: 거래처 목록에 없는 party_id 행은 client_name 이 빈 문자열 (loading 유지로 timeout)
  × S8: 지점 범위 설정 시에도 v2List 인자는 S1 과 동일 (subscribeScoped의 firestore mock 불일치)
```

---

## 3. 변경 파일 및 줄 수 검증
| 파일 경로 | 작업 내용 | 줄 수 (기준: <= 200) |
|---|---|---|
| `src/hooks/useSalesOrders.ts` | Firestore 구독 제거, v2List 병렬 조회, clientNamesRef 매핑, useV2Realtime 구독 | 147줄 (기존 184줄에서 -37줄 감소) |
| `src/hooks/sales-orders/salesOrderTypes.ts` | `mapSalesOrderDoc` 제거, `mapV2SalesOrderStatus`, `mapV2SalesOrderRow` 추가 | 55줄 |
| `src/hooks/useOrdersBranchScope.test.ts` | 레거시 Firestore 구독 단언 2개 삭제 (대체: S1, S8) | 156줄 |
| `src/app/[lang]/orders/sales-orders/__tests__/salesOrdersV2.ui.test.tsx` | v2 전환 기능 및 상태 매핑 검증 단위 테스트 8종(S1~S8) 신규 작성 | 138줄 |

> **시험 대체 내역**: `src/hooks/useOrdersBranchScope.test.ts`에서 삭제한 레거시 시험 2개(`useSalesOrders off (ALL): onSnapshot 1회`, `useSalesOrders on (['BR_1', '공통']): subscribeScoped`)는 `salesOrdersV2.ui.test.tsx`의 S1(onSnapshot 0회, v2List 직접 호출) 및 S8(지점 범위 설정 시에도 v2List 인자 불변, RLS 위임)로 완전 대체됨.

---

## 4. Firebase Ratchet 출력
```
[Firebase Ratchet] PASS: Firebase import 파일 수 832개 (기준선: 902개)
[Firebase Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 832 < 기준선 902
```
`useSalesOrders.ts`에서 `firebase/firestore`, `@/lib/firebase` import가 제거되어 import 파일 수가 추가 감소했습니다.

---

## 5. 검증 명령 실행 결과 (Verify Checks)
- **TypeScript 타입 체크**:
  - `npx tsc --noEmit -p .` → exit 0 (에러 0건)
- **단위 및 스코프 테스트**:
  - `npx vitest run src/hooks/useOrdersBranchScope.test.ts` → 1 파일 5개 테스트 통과 (exit 0)
  - `npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders/sales-orders/__tests__/salesOrdersV2.ui.test.tsx --pool=threads` → 1 파일 8개 테스트 통과 (exit 0)
  - `npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders --pool=threads` → 16 파일 35개 테스트 통과 (exit 0)
- **하네스 가드 및 래칫 검사**:
  - `node scripts/harness/line-guard.mjs` → `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)` PASS (exit 0)
  - `node scripts/harness/firebase-ratchet.mjs` → `PASS (832 < 902)` (exit 0)
  - `node scripts/harness/direct-fetch-ratchet.mjs` → `PASS (117 < 129)` (exit 0)
  - `node scripts/harness/kst-guard.mjs` → `PASS` (exit 0)
  - `node scripts/harness/view-inline-guard.mjs` → `PASS: 0 violations` (exit 0)
  - `node scripts/harness/modal-portal-guard.mjs` → `PASS: 0 unportaled modal elements` (exit 0)
  - `npm run lint` → `[lint-flat] errors=0 warnings=220 max=220` PASS (exit 0)
