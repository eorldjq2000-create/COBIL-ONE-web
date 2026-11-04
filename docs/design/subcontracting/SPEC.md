# 외주관리 — SPEC
## 1. 데이터
- 외주처: 기존 거래처(`Companies/{cc}/Clients` 또는 공급사)에 `is_subcontractor:true` + 외주처 가상 창고 1개(`warehouse.kind:'SUBCONTRACTOR'`) — 새 창고 개념 대신 기존 창고 구조 재사용(재고 이동이 그대로 동작).
- `Companies/{cc}/SubcontractOrders/{id}`: `{no, subcontractor_id, production_order_id?, process_name, item_id(가공품), qty, unit_price, materials:[{item_id, qty_per_unit, issued_qty, consumed_qty, loss_qty}], status:'DRAFT'|'ISSUED'|'PARTIAL_RECEIVED'|'RECEIVED'|'SETTLED'|'CANCELLED', due_date, branch_uid}`.
- `SubcontractReceipts/{id}`: `{order_id, received_qty, defect_qty, loss_by_material, inspection_id?, received_at}`.
- 정산: 기존 매입채무·전표 경로 사용(`src/services/scm/scm-actions/purchasePayment.ts` 의 월 마감 검사 패턴 포함).
## 2. API (`/api/production/subcontract/*`)
| 경로 | 동작(트랜잭션) |
|---|---|
| POST `/orders` | 외주 발주 생성(번호 채번 기존 유틸) |
| POST `/orders/{id}/issue` | 사급 자재: 본사 창고 → 외주처 창고 재고 이동(기존 재고 이동 서비스 재사용, LOT 이면 LOT 지정), issued_qty 증가 |
| POST `/orders/{id}/receive` | 가공품 입고(본사 창고 +), 소요 자재를 외주처 창고에서 차감(qty_per_unit × 양품+불량), 손실 기록, QMS 입고검사 대상이면 검사 생성 |
| POST `/orders/{id}/settle` | 입고분 × 단가 → 매입채무 + 전표(외주가공비 계정 — 계정과목표에 없으면 추가 목록 open), 월 마감 잠금 검사 |
| GET `/subcontractors/{id}/balance` | 외주처 창고 자재 잔량·미정산액 |
## 3. 불변식(시험)
issued = consumed + loss + 외주처 잔량, 입고 누계 ≤ 발주 수량(초과 시 409), 정산은 입고분만, 취소는 출고 전만(이후는 반품 절차).
## 4. 화면
생산 > 외주: 목록(상태 탭), 발주 등록, 상세(출고·입고·정산 탭), 외주처별 현황.

## 공통
상태 변경은 `/api/*` + firebase-admin 트랜잭션, `verifyUser` + 모듈 구독 게이트 + 권한(`canWriteFinance` 등 기존 키), 지점 스코프, 감사 `auditLogger`, KST, `apiError`, 화면 문구 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
