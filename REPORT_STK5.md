# REPORT_STK5

## 1. 작업 개요 (Intent)
- **STK5 — 사장님 결정(10-09 "1a 2a 3a", 경쟁 ERP 조사 _next/재고판단_경쟁ERP조사_20261009.md 근거) 재고 이력 3가지 구현**
  - **Q1 (지점 이동)**: `branch-transfer/route.ts`에서 `applyStockChangeInTx`를 적용하여 출발 창고(OUT) 및 도착 창고(IN)의 이동 전용 이력(`sub_type: '지점이동'`)을 항상 2건 생성. `transfer_log_id`로 상호 연결 및 알람 txPatch는 출발에만 적용. `abcXyzSummary.ts`에서 `sub_type === '지점이동'` 및 옛 `memo === 'BRANCH_TRANSFER_OUT'` 기록을 수요 집계에서 제외.
  - **Q3 (택배 자동입고)**: `autoGoodsReceipt.ts`에서 품목 update를 `applyStockChangeInTx`로 교체하여 재고 이력 1건(`sub_type: '택배자동입고'`, `created_by: 'SYSTEM_AUTO_RECEIPT'`) 추가. 기존 `InboundTransactions` 기록도 동일 트랜잭션에서 함께 보존.
  - **Q2 (실사 보류)**: `inventory-audits.ts`의 두 경로(`handleAuditInventory` 및 `handleCfoResolveAudit`)에서 실사 수량(`phys`)이 품질 보류량(`hold`)보다 작을 때 `adjustQcHoldInTx`로 보류량을 실사 수량까지 자동 축소하고, warnings 배열에 `{ item_id, item_name, previous_hold, new_hold, code: 'QC_HOLD_REDUCED_BY_AUDIT', message: '품질 화면의 보류 LOT 확인 필요' }` 추가. 이력 문서에 `qc_hold_adjusted: { from, to }` 필드 기록 (수량 차이 없을 때도 보류 축소 시 `type: 'ADJUST'`, `reason_code: 'AUDIT_HOLD_REDUCE'` 이력 1건 생성).
- **LOT 보류 문서 미수정 한계점 기록**:
  - 개별 LOT 단위 보류 문서(`InventoryLots`, `holds`)는 본 배치에서 임의로 수정하지 않으며, 품목 단위의 `qc_hold_qty`만 실사 수량에 맞춰 자동 축소합니다. 따라서 개별 보류 LOT의 실제 상태 조정을 위해 "품질 화면의 보류 LOT 확인 필요" 경고 안내 문구를 warning 메시지에 포함하여 반환합니다.

## 2. 수정한 기존 테스트 목록
- **기존 테스트 수정 없음 (0건)**: 모든 기존 테스트가 신규 동작과 완벽히 호환되어 무수정 통과함.

## 3. 신규 작성 테스트 파일 (4개)
1. `src/app/api/warehouse/branch-transfer/route.transferLog.test.ts`
   - 알람 없는 이동 시 OUT·IN 이력 2건(sub_type, list_id, counterpart_list_id, transfer_log_id) 검증 및 수량 결과 검증
   - 도착 신규 품목 생성 시 IN 이력의 item_id가 신규 생성 문서 ID와 일치 검증
   - 알람 교차 시 txPatch(is_alarm)는 OUT 이력에만 기록 검증
   - 재고 부족 시 트랜잭션 쓰기 0건 검증
2. `src/app/api/warehouse/abc-xyz/abcXyzSummary.transfer.test.ts`
   - 판매 OUT 10 + 지점이동 OUT 50 → 수요 10 검증
   - 옛 BRANCH_TRANSFER_OUT memo도 수요에서 제외 검증
   - 실사 OUT은 수요에 정상 포함 검증
3. `src/lib/scm/autoGoodsReceipt.ledger.test.ts`
   - Inventory_Transactions 이력 1건 필드 및 InboundTransactions 1건 함께 기록 검증
   - 이미 입고된 PO(wasAlreadyReceived) 경로 쓰기 0건 검증
   - 이동평균단가 계산 정상 유지 검증
4. `src/services/scm/scm-actions/inventory-audits.hold.test.ts`
   - 실사 3·보류 5 → 보류 increment -2, 경고 1건, 이력 qc_hold_adjusted 검증
   - 실사 5·보류 3 → 보류 쓰기 0건, 경고 0건 검증
   - 수량 차이 0 + 보류 축소 → ADJUST 이력 1건 검증
   - CFO 승인 경로(`handleCfoResolveAudit`)에서도 동일 동작 검증

## 4. 수정한 파일 목록 (owns 대조)
- `src/app/api/warehouse/branch-transfer/route.ts` (177줄)
- `src/app/api/warehouse/branch-transfer/route.transferLog.test.ts` (181줄)
- `src/app/api/warehouse/abc-xyz/abcXyzSummary.ts` (137줄)
- `src/app/api/warehouse/abc-xyz/abcXyzSummary.transfer.test.ts` (143줄)
- `src/lib/scm/autoGoodsReceipt.ts` (188줄)
- `src/lib/scm/autoGoodsReceipt.ledger.test.ts` (139줄)
- `src/services/scm/scm-actions/inventory-audits.ts` (192줄)
- `src/services/scm/scm-actions/inventory-audits.hold.test.ts` (169줄)
- `src/lib/inventory/applyStockChange.ts` (105줄)
- `REPORT_STK5.md` (본 파일)
모든 대상 파일 200줄 이하 준수.

## 5. verify 실제 실행 결과 (exit code: 0)
```
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-stk5


 Test Files  107 passed (107)
      Tests  614 passed (614)
   Start at  05:13:11
   Duration  25.84s (transform 10.14s, setup 0ms, import 254.83s, tests 6.40s, environment 20ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
