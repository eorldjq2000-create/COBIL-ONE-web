# 수입관리 — SPEC
## 1. 데이터
`Companies/{cc}/ImportShipments/{id}`: `{po_ids[], supplier_id, currency, fx_rate_at_po, bl_no, trade_doc_ids[], eta, customs:{declaration_no, cleared_at, duty, vat, fee}, costs:[{type:'FREIGHT'|'INSURANCE'|'OTHER', amount_krw}], allocation_method:'VALUE'|'QTY'|'WEIGHT', status:'ORDERED'|'SHIPPED'|'ARRIVED'|'CLEARED'|'RECEIVED'|'CLOSED'}`.
## 2. 계산 (순수 `src/lib/trade/import/*`)
`allocateLandedCost(lines, extras, method)` → 품목별 단가(원 단위, 합계 보정 규칙), `fxSettlement(po_rate, pay_rate, amount)` → 외환차손익(기존 계산기 재사용).
## 3. API `/api/trade/imports/*`
POST 생성(발주 연결), PATCH 선적·도착, POST `{id}/customs`(신고번호·세액 — 관세 조회 API 로 HS 세율 참고 표시만), POST `{id}/costs`, POST `{id}/receive`(배분 단가로 입고 — 기존 입고 서비스, 이동평균 반영), POST `{id}/settle`(외화 결제·차손익 전표, 월 마감 검사).
## 4. 시험
배분 3방식·합계 보정, 차손익 방향, 입고 단가 이동평균 반영, 상태 전이, 월 마감.

## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
