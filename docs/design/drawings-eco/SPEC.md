# 도면·ECO — SPEC
## 1. 데이터
`Boms/{id}/Versions/{rev}`(기존 BOM 을 rev A 로 이관 — 백필), `ProductionOrders.bom_rev` 추가(생성 시 고정), `Drawings/{id}` `{item_id, rev, file(문서관리 Documents 참조), status}`, `Ecos/{id}` `{no, item_ids, reason, from_rev, to_rev, effective_date, impact:{open_orders[], stock_qty, open_pos[]}, approval_doc_id, status:'DRAFT'|'REVIEW'|'APPROVED'|'EFFECTIVE'|'REJECTED'}`.
## 2. 동작
ECO 승인은 기존 전자결재(문서 유형 추가) 재사용, 적용일 크론(일 1회)이 새 rev 활성. 영향 분석은 순수 함수(진행 생산지시·재고·미입고 발주 집계).
## 3. API
`/api/production/bom/{id}/versions`(GET/POST), `/api/production/ecos/*`(생성·영향 분석·결재 상신·적용), `/api/production/drawings/*`(문서관리 업로드 재사용).
## 4. 시험
BOM 기존 데이터 백필 멱등, 생산지시 rev 고정, 영향 분석 집계, 적용일 경계(KST), 결재 반려 시 미적용.

## 공통
상태 변경 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
