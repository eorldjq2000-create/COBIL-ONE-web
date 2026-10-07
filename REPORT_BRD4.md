# BR-D4 구현 보고서: 출고·입고·반품·수금 새 격리 문서 branch_uid 서버 기록

## 1. 파일별 문서 생성 지점 및 지점 판정 기준

| 파일 | 줄 | 컬렉션 | 지점 판정 방식 (actor / source / common) |
|---|---|---|---|
| `src/lib/logistics/executeShipment.ts` | 138 | `Shipments` | `source` (수주 `salesData`) 우선, 폴백 `actor` (`actorBranch`) |
| `src/lib/logistics/executeShipment.parts.ts` | 124 | `Inventory_Transactions` | `source` (수주) / `actor` 전달값 (`branchUid`) |
| `src/lib/logistics/executeShipment.parts.ts` | 160 | `clientReceivables` | `source` (수주) / `actor` 전달값 (`branchUid`) |
| `src/lib/logistics/executeShipment.parts.ts` | 170 | `JournalEntries` | `source` (수주) / `actor` 전달값 (`branchUid`) |
| `src/lib/logistics/shipmentInstruct.ts` | 164 | `Shipments` | `source` (수주 `soData`) 우선, 폴백 `actor` (`actorBranch`) |
| `src/app/api/logistics/shipments/route.ts` | 84 | (호출부) | `executeShipment` 호출 시 `userData` 주입 |
| `src/app/api/trade/collections/route.ts` | 137 | `Collections` | `source` (`receivable_id` 채권) 우선, 폴백 `actor` |
| `src/app/api/trade/collections/route.ts` | 139 | `JournalEntries` | `source` (`receivable_id` 채권) 우선, 폴백 `actor` |
| `src/app/api/trade/collections/route.ts` | 143 | `clientReceivables` | `source` (`receivable_id` 채권) 우선, 폴백 `actor` |
| `src/services/sales/salesReturn.ts` | 111 | `Inventory_Transactions` | `source` (원 출하 `ship`) 우선, 폴백 `actor` |
| `src/services/sales/salesReturn.ts` | 139 | `clientReceivables` | `source` (원 출하 `ship`) 우선, 폴백 `actor` |
| `src/services/sales/salesReturn.ts` | 151 | `JournalEntries` | `source` (원 출하 `ship`) 우선, 폴백 `actor` |
| `src/services/sales/salesReturn.ts` | 165 | `SalesReturns` | `source` (원 출하 `ship`) 우선, 폴백 `actor` |
| `src/services/scm/scm-actions/shipments.ts` | 109 | `InboundOrders` | `source` (발주 `poData`) 우선, 폴백 `actor` |
| `src/services/scm/scm-actions/shipments.ts` | 131 | `Returns` | `source` (발주 `poData`) 우선, 폴백 `actor` |
| `src/services/scm/scm-actions/shipmentsInboundStock.ts` | 95 | `Inventory_Transactions` (기존) | `source` (발주) / `actor` 전달값 (`branchUid`) |
| `src/services/scm/scm-actions/shipmentsInboundStock.ts` | 138 | `Inventory_Transactions` (신규) | `source` (발주) / `actor` 전달값 (`branchUid`) |
| `src/services/scm/scm-actions/purchaseJournal.ts` | 105 | `JournalEntries` (지급 전표 빌더) | `source` (발주) / `actor` 전달값 (`branchUid`) |
| `src/services/scm/scm-actions/purchaseJournal.ts` | 151 | `JournalEntries` (매입 전표 기록) | `source` (발주) / `actor` 전달값 (`branchUid`) |
| `src/services/scm/scm-actions/qualityHelpers.ts` | 53 | `JournalEntries` (반품 전표 기록) | `source` (발주) / `actor` 전달값 (`branchUid`) |
| `src/services/scm/scm-actions/qualityHelpers.ts` | 67 | `QualityClaims` | `source` (발주 `poData`) 우선, 폴백 `actor` |
| `src/services/scm/scm-actions/quality.ts` | 149 | `Inventory_Transactions` | `source` (발주 `poData`) 우선, 폴백 `actor` |
| `src/services/scm/scm-actions/quality.ts` | 169 | `Returns` | `source` (발주 `poData`) 우선, 폴백 `actor` |
| `src/services/scm/scm-actions/purchasePayment.ts` | 129 | `JournalEntries` (역분개 전표) | `source` (발주 `poData`) 우선, 폴백 `actor` |

---

## 2. 파일 줄 수 전후 비교 (200줄 래칫 엄수)

모든 파일 200줄 미만 준수 (200줄 초과 방지를 위해 `<원본>.parts.ts`로 헬퍼 함수 수술적 분리 완료):

| 파일명 | 변경 전 줄 수 | 변경 후 줄 수 | 비고 |
|---|---|---|---|
| `src/lib/logistics/executeShipment.ts` | 148 | 157 | 200줄 미만 |
| `src/lib/logistics/executeShipment.parts.ts` | 158 | 174 | 200줄 미만 |
| `src/lib/logistics/shipmentInstruct.ts` | 166 | 175 | 200줄 미만 |
| `src/app/api/logistics/shipments/route.ts` | 87 | 88 | 200줄 미만 |
| `src/services/sales/salesReturn.ts` | 197 | 182 | 200줄 미만 (parts 분리) |
| `src/services/sales/salesReturn.parts.ts` | - | 67 | **[신규 분리 parts]** |
| `src/app/api/trade/collections/route.ts` | 155 | 160 | 200줄 미만 |
| `src/services/scm/scm-actions/shipments.ts` | 186 | 192 | 200줄 미만 |
| `src/services/scm/scm-actions/quality.ts` | 199 | 187 | 200줄 미만 (helpers 분리) |
| `src/services/scm/scm-actions/qualityHelpers.ts` | 125 | 159 | 200줄 미만 |
| `src/services/scm/scm-actions/purchaseJournal.ts` | 145 | 154 | 200줄 미만 |
| `src/services/scm/scm-actions/purchasePayment.ts` | 198 | 182 | 200줄 미만 (parts 분리) |
| `src/services/scm/scm-actions/purchasePayment.parts.ts` | - | 27 | **[신규 분리 parts]** |
| `src/services/scm/scm-actions/shipmentsInboundStock.ts` | 137 | 141 | 200줄 미만 |

---

## 3. 신규 단위 테스트 목록 (`*.branch.test.ts`)

모든 생성 경로에 대해 (a) 작성자 지점 'B1' 반영, (b) 작성자 지점 없음 'HQ' 폴백, (c) payload 지점 'X' 무시, (d) 원천 지점 'B2' 승계, (f) 비정상 요청 거절 시 쓰기 0회 기계적 검증 완료:

1. `src/lib/logistics/executeShipment.branch.test.ts` (162줄, 5개 테스트 통과)
2. `src/lib/logistics/shipmentInstruct.branch.test.ts` (119줄, 5개 테스트 통과)
3. `src/app/api/trade/collections/route.branch.test.ts` (117줄, 5개 테스트 통과)
4. `src/services/sales/salesReturn.branch.test.ts` (145줄, 5개 테스트 통과)
5. `src/services/scm/scm-actions/shipments.branch.test.ts` (135줄, 5개 테스트 통과)
6. `src/services/scm/scm-actions/quality.branch.test.ts` (141줄, 5개 테스트 통과)
7. `src/services/scm/scm-actions/purchasePayment.branch.test.ts` (126줄, 5개 테스트 통과)
8. `src/services/scm/scm-actions/purchaseJournal.branch.test.ts` (56줄, 3개 테스트 통과)
9. `src/services/scm/scm-actions/shipmentsInboundStock.branch.test.ts` (105줄, 3개 테스트 통과)

---

## 4. verify 실행 결과 (끝 10줄)

```text
 PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-brd4


 Test Files  99 passed (99)
      Tests  596 passed (596)
   Start at  06:13:53
   Duration  14.53s (transform 8.04s, setup 0ms, import 146.25s, tests 2.42s, environment 16ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
