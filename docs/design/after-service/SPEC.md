# AS — SPEC
## 1. 데이터
`Companies/{cc}/ServiceTickets/{id}`: `{no, client_id, item_id, serial?, symptom, photos[], warranty:'IN'|'OUT'|'UNKNOWN', assignee_uid, mode:'VISIT'|'CARRY_IN', status:'RECEIVED'|'ASSIGNED'|'IN_REPAIR'|'DONE'|'CLOSED'|'CANCELLED', parts:[{item_id, qty, unit_price, issued_tx_id}], labor_minutes, labor_rate, charge_total, invoice_ref?, history[], branch_uid}`.
- 부품 출고: 기존 재고 차감 서비스(LOT/시리얼 대응), 유상 청구: 기존 매출·전표 경로(`calculateOrderAmounts` 절사).
- 사진: 기존 R2 업로드 유틸(크기·MIME 검사).
## 2. API `/api/service/tickets/*`
POST 접수, POST `{id}/assign`, POST `{id}/parts`(재고 차감 트랜잭션), POST `{id}/complete`, POST `{id}/charge`(유상 — 매출·전표, 월 마감 검사), GET 목록·통계(유형·재발: 같은 시리얼 90일 내 재접수).
## 3. 시험
상태 전이 표, 보증 판정(대장 연동, 시리얼 없으면 UNKNOWN), 부품 재고 일치, 청구 금액 절사, 재발 판정, 지점 격리.

## 공통
상태 변경은 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
