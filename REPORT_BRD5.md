# REPORT: BR-D5 재고 — 새 격리 문서에 작성자/원천 지점 branch_uid 서버 기록

## 1. 파일별 생성 지점 표

| 파일 | 라인 | 생성 컬렉션 | 지점 결정 방식 | 설명 |
|---|---|---|---|---|
| `src/app/api/inventory/items/route.ts` | 76 | `Inventory_Transactions` | `actor` (`userData`) | 초기 수량 입고 트랜잭션 |
| `src/app/api/inventory/stock-adjust/route.ts` | 121 | `Inventory_Transactions` | `actor` (`authResult.userData`) | 모바일 현장 입출고 트랜잭션 |
| `src/app/api/inventory/transactions/route.ts` | 149 | `Inventory_Transactions` | `actor` (`userProfile`) | 관리자 직접 재고수정 트랜잭션 |
| `src/app/api/warehouse/barcode/route.ts` | 152 | `Inventory_Transactions` | `actor` (`authResult.userData`) | 바코드 스캔 입출고 트랜잭션 |
| `src/services/inventory/excelImportCommit.ts` | 132 | `Inventory_Transactions` | `actor` (`resolveActorBranchUid`) | 엑셀 일괄 등록 - 기존 품목 추가 입고 |
| `src/services/inventory/excelImportCommit.ts` | 167 | `Inventory_Transactions` | `actor` (`resolveActorBranchUid`) | 엑셀 일괄 등록 - 신규 품목 초기 입고 |
| `src/services/inventory/itemUpdate.ts` | 129 | `Inventory_Transactions` | `actor` (`resolveActorBranchUid`) | 품목 수정 - 수량 증감 트랜잭션 |
| `src/services/scm/scm-actions/inventory-audits.ts` | 56 | `InventoryAuditDrafts` | `actor` (`resolveActorBranchUid`) | 재고 실사 초안 생성 |
| `src/services/scm/scm-actions/inventory-audits.ts` | 80 | `Inventory_Transactions` | `actor` (`resolveActorBranchUid`) | 재고 실사 자동반영 트랜잭션 |
| `src/services/scm/scm-actions/inventory-audits.ts` | 148 | `Inventory_Transactions` | `source` (`draftData`) / `actor` | CFO 승인 실사 반영 트랜잭션 |
| `src/app/api/warehouse/branch-transfer/route.ts` | 126 | `Inventory_Transactions` | `source` (`sourceData`) / `actor` | 지점간 이동 출발 창고 출고 알람 트랜잭션 |

## 2. 줄 수 전후 비교 (200줄 규칙 준수)

| 파일 | 변경 전 줄 수 | 변경 후 줄 수 | 비고 |
|---|---|---|---|
| `src/app/api/inventory/items/route.ts` | 200 | 164 | DELETE 핸들러를 `route.parts.ts`(44줄)로 분리 re-export |
| `src/app/api/inventory/stock-adjust/route.ts` | 145 | 147 | - |
| `src/app/api/inventory/transactions/route.ts` | 181 | 183 | - |
| `src/app/api/warehouse/barcode/route.ts` | 194 | 196 | - |
| `src/services/inventory/excelImportCommit.ts` | 185 | 188 | - |
| `src/services/inventory/itemUpdate.ts` | 190 | 195 | - |
| `src/services/scm/scm-actions/inventory-audits.ts` | 150 | 157 | - |
| `src/app/api/warehouse/branch-transfer/route.ts` | 154 | 156 | - |

## 3. 신규 branch guard 테스트 파일 목록

- `src/app/api/inventory/items/route.branch.test.ts` (4 passed)
- `src/app/api/inventory/stock-adjust/route.branch.test.ts` (4 passed)
- `src/app/api/inventory/transactions/route.branch.test.ts` (4 passed)
- `src/app/api/warehouse/barcode/route.branch.test.ts` (4 passed)
- `src/services/inventory/excelImportCommit.branch.test.ts` (4 passed)
- `src/services/inventory/itemUpdate.branch.test.ts` (4 passed)
- `src/services/scm/scm-actions/inventory-audits.branch.test.ts` (5 passed)
- `src/app/api/warehouse/branch-transfer/route.branch.test.ts` (5 passed)

전체 vitest 스위트: 64 test files, 377 passed.

## 4. Verify 결과 (끝 10줄)

```
PASS view-inline guard: 0 violations found
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-brd5


 Test Files  64 passed (64)
      Tests  377 passed (377)
   Start at  06:28:43
   Duration  7.04s (transform 4.54s, setup 0ms, import 60.06s, tests 3.03s, environment 10ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
