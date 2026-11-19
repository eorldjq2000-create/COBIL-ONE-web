# 코빌원 Postgres 도메인 지도

기준: `00_ADR.md`(2026-11-06), 특히 D1~D13과 D11. 이 문서는 기존 Firestore 자료를 이전하는 설계가 아니다. 기존 코드는 기능 범위와 계산 로직을 확인하는 읽기 전용 근거이며, 새 업무 원장은 Supabase Postgres(서울) 하나다.

## 0. 전 도메인 공통 계약

- 신뢰 경계는 API 서버, RLS 는 앱 코드 실수를 막는 2차 방어선이다. API 서버가 1차 인증 및 권한을 확인한 후 `SECURITY DEFINER` 함수 `app.begin_request(p_user_id, p_company_id, p_branch_id)`를 호출하여 멤버십을 검증하고 트랜잭션 로컬 검증 키(`app.request_id`, `app.ctx_verified`)를 주입한다. 대리접속은 `app.begin_impersonation(세션 id)` 전용 함수로만 수행된다.
- 롤 분리: 로그인 불가 소유자 롤 `cobil_owner`(테이블 소유)와 로그인 앱 롤 `cobil_app`(`NOSUPERUSER NOBYPASSRLS NOCREATEROLE`)으로 분리한다. `cobil_app`은 원장·감사·확정 문서 테이블의 DELETE·TRUNCATE·TRIGGER 권한이 없으며, 권한·멤버십·설정 테이블 쓰기는 `SECURITY DEFINER` 관리 함수로만 제어된다.
- 모든 업무행은 불변 `company_id`를 가진다. 회사 전체 자료는 `branch_id IS NULL`, 지점 자료는 유효한 `branch_id`를 가져야 하며 회사·지점 불일치는 DB가 거부한다. `tax_unit_id`는 세금계산서·부가세의 사업장 범위다.
- PK는 DB에서 생성하는 UUIDv7이다. 사람용 번호는 `document_sequence`를 행 잠금한 트랜잭션에서 회사·문서종류·연도별(필요 시 사업장별)로 발급하며 재사용하지 않는다. 사업장별 번호 발급 시 번호 중복 충돌을 방지하기 위해 업무 테이블의 유일키 또한 `unique nulls not distinct(company_id, tax_unit_id, document_no)`로 순번 범위와 완전히 일치시킨다.
- 단가는 `numeric(20,4)`를 허용하고, 공급가액·세액·합계 등 모든 원화 금액은 `bigint` 원 단위 정수다. 외화는 `numeric(20,4)`·ISO 통화코드·`numeric(20,10)` 환율·출처·기준일을 거래 시점에 스냅숏한다. 수량은 `numeric(20,6)`이다.
- 사건 시각은 `timestamptz`, 회계일·근무일은 KST 의미의 `date`다. 업무 문서는 물리 삭제 대신 취소 상태와 취소 감사열을 남긴다. 추가 전용 원장은 정정행으로만 보정한다.
- 쓰기는 인증 → `begin_request` 트랜잭션 컨텍스트 주입 → 권한 검증 → DML 실행 + 공통 감사 트리거 → 신호 순서다. 모든 업무 테이블은 `FORCE ROW LEVEL SECURITY`를 유지하여 `begin_request` 검증 키가 없거나 비소속 컨텍스트를 직접 `set_config`로 위조 시 fail-closed(0건)된다.
- 전표 생성 흐름: 확정 전표는 무결성 제약상 반드시 `DRAFT` 상태로 헤더를 먼저 생성한 후 분개선(`journal_line`)들을 삽입하고, 최종적으로 상태를 `POSTED`로 변경하여 확정한다. 확정 시 차대 일치·0원 금지·분개선 필수 여부가 DB에서 강제 검증된다.
- 수불 및 재고: `stock_balance`(회사·품목·위치·LOT/시리얼, on_hand·reserved·hold) 테이블을 수불 게시 트리거가 같은 트랜잭션에서 `SELECT ... FOR UPDATE`로 잠그고 갱신한다. 가용량(`on_hand - reserved - hold`)이 음수가 되면 회사 설정(`allow_negative_stock`)이 허용하지 않는 한 예외를 발생시켜 동시 출고 경쟁을 직렬화 차단한다.
- 공통 모듈 마감 가드: `module_closing_lock`을 재고 수불·급여·세금계산서·전표에 공통 가드 트리거로 연결하여 마감월의 데이터 변경을 일괄 차단한다.
- 공통 관계: 업무 문서 → `file_link`, `approval_instance`, `audit_event`, `outbox_event`, `realtime_signal`; 보존 대상 → `retention_policy`/`legal_hold`/`destruction_item`.
- 단순화 및 유지: 블록체인식 해시 체인 및 외부 앵커링은 제거하고 추가 전용 감사 테이블 + 수정·삭제 금지 트리거로 보호한다. 업무 테이블 쓰기 시 공통 감사 트리거를 통해 같은 트랜잭션에서 감사 행이 자동 기록되며, 감사 실패 시 업무 쓰기도 함께 롤백(fail-closed)된다. 파기 워크플로는 요청→승인→실행→기록 4단계로 운영한다. 반면 대리접속 테이블 3개, CRP(능력소요계획), 금형·설비, AI 기록(프롬프트 원문 저장은 회사 설정 opt-in)은 도메인 범위를 유지한다.

## 1. 회사·조직·인증·권한·설정

- 테이블: `company`, `tax_unit`, `branch`, `org_unit`, `branch_transfer`, `company_setting`, `member`, `membership`, `role_grade`, `permission_grant`, `request_context`.
- 관계: 한 회사에 여러 사업장·지점·조직이 있고, 한 인증 사용자(`member.auth_user_id`)는 기간이 다른 여러 `membership`을 가진다. `branch_transfer`는 직원의 지점 간 이동/전배 이력을 관리한다. `request_context`는 `app.begin_request`가 생성하는 트랜잭션 요청 컨텍스트 행을 기록하여 RLS 검증의 기준점으로 사용된다.
- 상태: 회사 `ACTIVE → SUSPENDED → TERMINATING → RETAINED → DESTROYED`; 소속 `INVITED → ACTIVE → SUSPENDED/ENDED`; 전배 `REQUESTED → APPROVED → COMPLETED/CANCELLED`.
- 불변식: 변경 가능한 회사코드·사업자번호를 FK로 쓰지 않는다. 지점 미지정은 전사 권한 승격이 아니다. 직급 문자열이 아니라 회사별 등급과 권한 부여를 사용한다. `cobil_app` 롤은 멤버십·권한·설정 테이블을 직접 수정할 수 없으며 오직 `SECURITY DEFINER` 관리 함수(`manage_membership`, `manage_permission`, `manage_company_setting`)로만 쓰기가 허용된다.
- 기존 근거: `src/app/api/companies/route.ts`, `src/app/api/company/route.ts`, `src/app/api/hr/departments/route.ts`, `src/app/api/hr/staff/effective-permissions/route.ts`, `apps/admin/src/app/api/admin/create-company/route.ts`, `board_anti.md:12`.

## 2. 거래처·주소·연락처·계좌 기준정보

- 테이블: `party`, `party_site`, `party_contact`, `party_bank_account`, `party_role`.
- 관계: 법적 당사자와 영업명·사업장·담당자·지급계좌를 분리하고, 고객/공급사/외주사 역할은 기간화한다.
- 상태: 당사자 `ACTIVE → ON_HOLD → INACTIVE`; 계좌 `PENDING → VERIFIED → ACTIVE → REVOKED`.
- 불변식: 정규화 코드의 회사 내 중복을 막고, 민감 계좌 원문은 암호문·마스킹값·키 버전으로 저장한다. 계좌 변경은 감사 대상이지만 SoD 자체는 DB에서 강제하지 않는다.
- 기존 근거: `src/app/api/finance/counterparties/route.ts`, `src/app/api/sales/crm/customers/route.ts`, `src/services/purchase/rfqService.ts`.

## 3. 품목·단위·가격·세금 기준정보

- 테이블: `uom`, `uom_conversion`, `item_template`, `item`, `item_barcode`, `price_list`, `price_rule`, `tax_code`.
- 관계: 템플릿에 SKU 변형이 속하고 품목은 기준 단위·추적방식(없음/LOT/시리얼)·안전재고(`safety_stock`)·조달 리드타임(`lead_time_days`)을 보유한다. 가격·세금 규칙은 유효기간 버전이며 주문행에 단가(numeric 허용)와 금액(bigint 원화) 결과를 스냅숏한다.
- 상태: 품목 `DRAFT → ACTIVE → DISCONTINUED`; 가격표 `DRAFT → ACTIVE → EXPIRED`.
- 불변식: 단위 환산 분모는 0이 아니며 동일 차원만 환산한다. 코드의 공백·대소문자 변형 중복을 막는다. 과거 문서는 최신 가격·세율로 재계산하지 않는다.
- 기존 근거: `src/app/api/inventory/items/route.ts`, `src/app/api/sales/price-list/route.ts`, `src/services/sales/orderPricing.ts`.

## 4. CRM

- 테이블: `crm_lead`, `crm_activity`, `crm_opportunity`, `crm_stage_history`.
- 관계: 리드는 거래처·기회로 전환될 수 있고 기회는 견적/수주로 이어진다. 활동과 단계 이력은 별도 보존한다.
- 상태: 리드 `NEW → QUALIFIED → CONVERTED` 또는 `LOST`; 기회 `OPEN → WON/LOST/CANCELLED`.
- 불변식: 전환은 멱등하며 동일 리드에서 중복 거래처·기회를 만들지 않는다. 확률과 예상금액은 단계 변경 시점에 이력화한다.
- 기존 근거: `src/app/api/sales/crm/leads/route.ts`, `src/app/api/sales/crm/opportunities/route.ts`, `src/app/api/crm/ocr/business-card/route.ts`.

## 5. 영업·계약·수주·출하·반품·영업목표

- 테이블: `sales_target`, `sales_quotation`, `sales_quotation_line`, `sales_contract`, `sales_order`, `sales_order_line`, `sales_fulfillment_link`, `sales_return`, `sales_return_line`, `sample_request`.
- 관계: 견적 → 계약/수주 → 재고 예약·출하 → 청구를 별 문서로 연결하고, 부분 출하·부분 반품은 연결행 수량으로 표현한다. `sales_target`은 사원·팀별 연도/기간별 목표 매출 및 실적을 관리한다.
- 상태: 견적 `DRAFT → SENT → ACCEPTED/REJECTED/EXPIRED`; 수주 `DRAFT → APPROVED → PARTIALLY_FULFILLED → FULFILLED/CANCELLED`; 반품 `REQUESTED → APPROVED → RECEIVED → REFUNDED/CLOSED`; 샘플요청 `DRAFT → REQUESTED → SHIPPED → CLOSED`.
- 불변식: 주문 헤더(`sales_order`)에 공급가액(`supply_amount_krw`)·부가세(`tax_amount_krw`)·합계(`total_amount_krw`)·납기희망일(`delivery_due_date`)·배송지(`shipping_address`)·수령인(`recipient_name`)을 보존하고, 주문행(`sales_order_line`)에 라인별 납기(`delivery_due_date`)·단가(`unit_price`, numeric 허용)·공급가액(`supply_amount_krw`)을 스냅숏한다. 문서 유일키는 `(company_id, tax_unit_id, document_no)`로 사업장별 순번 발급 체계와 일치시킨다.
- 기존 근거: `src/app/api/trade/quotations/route.ts`, `src/app/api/sales/orders/approve/route.ts`, `src/app/api/sales/contracts/route.ts`, `src/app/api/sales/returns/route.ts`, `board_anti.md:13`.

## 6. 구매·발주·입고·검수·매입·발주추천

- 테이블: `purchase_recommendation_queue`, `purchase_requisition`, `purchase_requisition_line`, `request_for_quote`, `supplier_quote`, `purchase_order`, `purchase_order_line`, `goods_receipt`, `goods_receipt_line`, `purchase_match`.
- 관계: 구매요청 → RFQ/견적 → 발주 → 입고/QC → 매입송장/지급을 연결한다. `purchase_recommendation_queue`는 MRP/재고 기반 자동 발주 추천 큐를 관리한다. `purchase_match`가 발주·입고·송장의 3점 대사를 기록한다.
- 상태: 발주추천 `PENDING → APPROVED/REJECTED/ORDERED`; 요청 `DRAFT → SUBMITTED → APPROVED/REJECTED`; 발주 `DRAFT → ISSUED → PARTIALLY_RECEIVED → RECEIVED/CANCELLED`; 입고 `PENDING_QC → ACCEPTED/REJECTED`.
- 불변식: 발주 헤더(`purchase_order`)에 입고 예정일(`expected_receipt_date`)·납품 창고(`warehouse_id`)·합계 금액(`total_amount_krw`)을 보존한다. 입고 라인(`goods_receipt_line`)에 불합격 사유(`rejection_reason`)와 입고 창고 위치(`location_id`)를 기록한다. 미검수 수량은 가용재고가 아니며 문서 유일키는 `(company_id, tax_unit_id, document_no)`로 관리한다.
- 기존 근거: `src/app/api/trade/purchase-requests/route.ts`, `src/app/api/trade/rfqs/route.ts`, `src/app/api/trade/purchase-orders/route.ts`, `src/services/purchase/requisitionService.ts`, `board_anti.md:14`.

## 7. 재고·창고·LOT·시리얼·평가·ABC-XYZ

- 테이블: `warehouse`, `stock_location`, `inventory_lot`, `inventory_serial`, `stock_movement`, `stock_movement_allocation`, `stock_balance`, `inventory_valuation_layer`, `inventory_reservation`, `inventory_count`, `inventory_count_line`, `abc_xyz_analysis`.
- 관계: 창고 아래 계층 위치가 있고, 추가 전용 `stock_movement`가 품목·출발/도착 위치·LOT/시리얼을 연결한다. `stock_balance`는 회사·품목·위치·LOT/시리얼별 현재고(`on_hand`), 예약(`reserved`), 품질보류(`hold`) 잔액을 관리한다. 평가층은 이동별 원가를 보존하며, `abc_xyz_analysis`는 정기/수시 재고 분석 등급 스냅숏을 보존한다.
- 상태: 이동 `PENDING → POSTED`(게시 후 불변, 정정 이동만 허용); LOT `AVAILABLE → HOLD/EXPIRED/RECALLED`; 실사 `DRAFT → COUNTING → APPROVED → POSTED`.
- 불변식: 수불 게시 트리거가 같은 트랜잭션에서 `stock_balance` 행을 `SELECT ... FOR UPDATE`로 행 잠금 후 직렬화 갱신한다. 가용량(`on_hand - reserved - hold`)이 음수가 되면 회사 설정 `allow_negative_stock`이 true가 아니면 출고 시 가용고 초과를 DB에서 원천 차단하여 동시 출고 경쟁을 방지한다. `module_closing_lock`에 의해 마감된 월의 수불 등록/변경은 거부된다. 문서 유일키는 `(company_id, tax_unit_id, document_no)` 체계를 따른다.
- 기존 근거: `src/app/api/inventory/transactions/route.ts`, `src/app/api/inventory/lots/route.ts`, `src/app/api/inventory/serials/route.ts`, `src/app/api/inventory/valuation/moving-average/route.ts`, `board_anti.md:84`.

## 8. 물류·배송·운임

- 테이블: `carrier`, `vehicle`, `driver`, `shipment`, `shipment_line`, `dispatch_sheet`, `freight_cost`, `parcel_contract`, `parcel_issue`.
- 관계: 출하가 배송/배차에 연결되고 운임은 배송·거래처·원가 대상에 배부된다. 택배 계약과 오류 재처리는 업무 문서로 남는다.
- 상태: 배송 `PLANNED → INSTRUCTED → PICKED → SHIPPED → DELIVERED/CANCELLED`; 배차표 `DRAFT → RELEASED → CLOSED/CANCELLED`; 오류 `OPEN → RETRYING → RESOLVED/FAILED`.
- 불변식: 송장번호·외부 추적키 중복을 막고 웹훅은 멱등 처리한다. 확정 운임은 취소/조정행으로 고친다.
- 기존 근거: `src/app/api/logistics/shipments/route.ts`, `src/app/api/logistics/dispatch/sheets/route.ts`, `src/app/api/logistics/freight/route.ts`, `src/app/api/logistics/parcel/issues/route.ts`.

## 9. 생산·BOM·공정·WIP·원가

- 테이블: `bom`, `bom_component`, `routing`, `routing_operation`, `production_order`, `production_operation`, `production_material`, `production_output`, `wip_event`, `cost_run`, `cost_component`.
- 관계: 승인 BOM/라우팅 버전을 생산오더에 스냅숏한다. 자재 투입·작업시간·산출·부산물·스크랩 이벤트가 수불과 실제원가의 원천이다.
- 상태: BOM `DRAFT → APPROVED → OBSOLETE`; 생산오더 `PLANNED → RELEASED → IN_PROGRESS → COMPLETED/CANCELLED`; 원가런 `DRAFT → CALCULATED → POSTED`.
- 불변식: 완료 전에 실제 투입·시간·산출이 존재해야 한다. 생산 완료와 수불/WIP/원가 이벤트는 한 트랜잭션 또는 outbox 멱등 처리로 연결한다.
- 기존 근거: `src/app/api/production/bom/route.ts`, `src/app/api/production/orders/route.ts`, `src/app/api/production/complete/route.ts`, `src/services/costing/costRunService.ts`.

## 10. ECO·도면

- 테이블: `engineering_change_order`, `eco_impact`, `drawing_revision`.
- 관계: ECO가 BOM·라우팅·도면 개정을 묶고 영향 품목/재고/생산오더를 기록한다.
- 상태: `DRAFT → IMPACT_REVIEW → APPROVED → EFFECTIVE/CANCELLED`.
- 불변식: 승인 전 개정은 생산에 사용할 수 없고, 발효 뒤 기존 생산오더 스냅숏을 소급 변경하지 않는다.
- 기존 근거: `src/app/api/production/ecos/route.ts`, `src/app/api/production/ecos/drawings/route.ts`, `src/services/production/ecos/bomRevisionService.ts`.

## 11. 수요예측·MPS·MRP·CRP

- 테이블: `demand_forecast`, `forecast_bucket`, `mps_plan`, `mps_item`, `mrp_run`, `mrp_requirement`, `crp_run`, `crp_load`.
- 관계: 확정 예측 → MPS → MRP 전개 → 계획 생산/발주 제안으로 연결하고 CRP가 작업장 능력 대비 부하를 계산한다.
- 상태: 계획/런 `DRAFT → RUNNING → CALCULATED → FROZEN/RELEASED`, 실패 시 `FAILED` 후 재실행.
- 불변식: 입력 기준시점·BOM 버전·재고 스냅숏·알고리즘 버전을 보존한다. 같은 멱등키의 중복 런은 만들지 않는다. 확정본은 덮어쓰지 않고 새 버전을 만든다.
- 기존 근거: `src/app/api/production/forecast/run/route.ts`, `src/app/api/production/mps/plan-run/route.ts`, `src/app/api/mrp/runs/route.ts`, `src/app/api/production/crp/run/route.ts`.

## 12. 외주

- 테이블: `subcontract_order`, `subcontract_order_line`, `subcontract_material_issue`, `subcontract_receipt`, `subcontract_settlement`.
- 관계: 외주 발주에 사급자재 출고, 외주처 재고, 가공품 입고/QC, 정산을 연결한다.
- 상태: `DRAFT → ISSUED → MATERIAL_ISSUED → PARTIALLY_RECEIVED → RECEIVED → SETTLED/CANCELLED`.
- 불변식: 사급 잔량은 출고-소비-반환 원장으로 계산한다. 수령/정산 수량은 발주를 초과하지 않으며 외주처 창고를 일반 사내 가용재고로 보지 않는다.
- 기존 근거: `src/app/api/production/subcontract/orders/route.ts`, `src/services/production/subcontract/issueService.ts`, `src/services/production/subcontract/settleService.ts`.

## 13. 설비·금형·예방보전

- 테이블: `equipment`, `tooling`, `maintenance_plan`, `maintenance_work_order`, `downtime_event`, `maintenance_cost`.
- 관계: 설비/금형에 예방보전 주기·작업오더·정지시간·부품/노무 비용을 연결한다.
- 상태: 자산 `ACTIVE → DOWN → RETIRED`; 정비오더 `PLANNED → RELEASED → IN_PROGRESS → COMPLETED/CANCELLED`.
- 불변식: 정지 종료는 시작보다 늦고 중복 구간은 정책에 따라 차단한다. 금형 shot/수명 경계값은 음수가 될 수 없고 정비 완료 이력은 삭제하지 않는다.
- 기존 근거: `src/app/api/production/pm/route.ts`, `src/app/api/production/micro-stop/route.ts`, `src/app/api/production/oee/route.ts`.

## 14. 품질·클레임

- 테이블: `quality_spec`, `quality_spec_item`, `quality_inspection`, `quality_result`, `nonconformance`, `capa`, `quality_hold`, `calibration`, `quality_certificate`, `quality_claim`.
- 관계: 규격 버전 → 입고/공정/출하 검사 → 부적합 → 격리/CAPA를 LOT 계보와 연결한다. `quality_claim`은 고객 및 공급사의 품질 클레임 접수·원인분석·보상·CAPA 연계를 관리한다.
- 상태: 검사 `PLANNED → IN_PROGRESS → PASSED/FAILED/CONCESSION`; NCR `OPEN → INVESTIGATING → CAPA/CLOSED`; CAPA `OPEN → IMPLEMENTED → VERIFIED → CLOSED`; 클레임 `RECEIVED → INVESTIGATING → ACCEPTED/REJECTED → RESOLVED → CLOSED`.
- 불변식: 판정 당시 규격과 샘플링을 스냅숏한다. HOLD LOT는 출고할 수 없다. 양보승인은 사유·승인자를 보존한다. 문서 유일키는 `(company_id, tax_unit_id, document_no/claim_no)` 체계를 따른다.
- 기존 근거: `src/app/api/qms/specs/route.ts`, `src/app/api/qms/inspections/route.ts`, `src/app/api/qms/ncrs/route.ts`, `src/app/api/qms/capas/route.ts`, `board_anti.md:17`.

## 15. 회계·전표·기간·채권채무·마감잠금

- 테이블: `fiscal_year`, `accounting_period`, `module_closing_lock`, `account`, `accounting_dimension`, `journal_entry`, `journal_line`, `open_item`, `open_item_allocation`, `exchange_rate_snapshot`.
- 관계: 전표는 하나 이상의 분개선을 가지며 각 선은 계정·관리차원·원문서에 연결된다. 송장/지급은 오픈아이템과 N:M 배부로 부분정산한다. `module_closing_lock`은 전사 회계기간 외에 모듈별(ACCOUNTING, SALES, PURCHASE, INVENTORY, PAYROLL) 부분 마감 및 거래 잠금을 관리한다.
- 상태: 전표 `DRAFT → POSTED`; 정정은 원전표를 참조하는 새 `POSTED` 역분개. 기간 `OPEN → CLOSED`, 재개 시 별도 감사.
- 불변식: 확정 전표는 무결성 규칙상 DRAFT 생성 → 분개선(`journal_line`) 입력 → POSTED 상태 확정 순서로만 처리된다. POSTED는 분개선 필수, 0원만인 전표 금지, 기준통화 차변합=대변합을 DB 제약으로 강제한다. POSTED 행 수정/삭제 금지. 닫힌 기간 및 `module_closing_lock` 마감월의 전표/분개선 쓰기는 DB 공통 가드 트리거가 fail-closed한다.
- 기존 근거: `src/app/api/finance/journal-entries/route.ts`, `src/app/api/finance/journal/reverse/route.ts`, `src/app/api/finance/settings/month-lock/route.ts`, `src/app/api/finance/ledger/allocations/route.ts`, `board_anti.md:18,59`.

## 16. 세무·전자세금계산서·부가세

- 테이블: `tax_invoice`, `tax_invoice_line`, `tax_transmission_attempt`, `vat_return`, `vat_return_line`.
- 관계: 세금계산서는 사업장·공급/공급받는 자·원거래·수정 원본을 연결하고, 전송 시도는 outbox 큐 이벤트(`outbox_event_id`)와 직접 연결하여 단일 outbox 파이프라인에서 팝빌·홈택스 재시도를 관리한다.
- 상태: 세금계산서 `DRAFT → ISSUED → QUEUED → TRANSMITTED/FAILED`, 수정은 원본 참조 새 문서; 신고 `DRAFT → REVIEWED → FILED`.
- 불변식: `tax_invoice`는 발행(`ISSUED`) 전 거래처 사업자등록번호(`counterparty_biz_reg_no`), 거래처 상호(`counterparty_company_name`), 거래처 대표자명(`counterparty_representative_name`), 공급가액(`supply_amount_krw > 0`), 법적 스냅샷(`legal_snapshot`)의 존재 및 유효성을 필수 검사한다. 발행(`ISSUED`) 후에는 금액·당사자·스냅샷 수정 및 삭제가 DB 트리거로 전면 차단되며(수정은 수정세금계산서 새 행 발행), `module_closing_lock` 마감월의 세금계산서 작성·변경도 차단된다. 승인번호 중복을 막고 외부 발행/전송은 outbox 멱등키로 실행한다.
- 기존 근거: `src/app/api/finance/tax/issue/route.ts`, `src/app/api/finance/tax/modify/route.ts`, `src/app/api/finance/vat/route.ts`, `src/app/api/finance/vat/hometax/collect/route.ts`.

## 17. 은행·대사·고정자산

- 테이블: `bank_account`, `bank_transaction`, `bank_reconciliation`, `fixed_asset`, `depreciation_schedule`, `asset_event`.
- 관계: 외부 원문 거래와 내부 전표를 N:M 대사하고, 고정자산 취득·이동·상각·처분을 전표에 연결한다.
- 상태: 은행거래 `UNMATCHED → PARTIALLY_MATCHED → MATCHED/IGNORED`; 자산 `DRAFT → ACTIVE → DISPOSED`.
- 불변식: 공급자 원문·해시·외부키는 불변이고 중복 수집을 막는다. 상각 스케줄은 게시된 전표를 소급 변경하지 않는다.
- 기존 근거: `src/app/api/finance/bank/transactions/route.ts`, `src/app/api/finance/bank/transactions/[id]/match/route.ts`, `src/app/api/finance/fixed-assets/route.ts`, `src/app/api/finance/fixed-assets/depreciation/run/route.ts`.

## 18. 예산·자금·경비·법인카드

- 테이블: `budget`, `budget_line`, `budget_commitment`, `cash_flow_plan`, `cash_flow_item`, `expense_claim`, `expense_line`, `corporate_card`, `card_transaction`, `card_claim`.
- 관계: 예산 버전/라인에 발주·경비의 약정/실적을 연결하고, 자금계획은 확정/예상 유입·유출을 기간별로 보존한다. 카드거래는 경비청구와 대사한다.
- 상태: 예산 `DRAFT → SUBMITTED → APPROVED → ACTIVE → CLOSED`; 경비 `DRAFT → SUBMITTED → APPROVED/REJECTED → PAID`; 카드거래 `UNCLAIMED → CLAIMED → POSTED`.
- 불변식: 예산 통제는 회사 정책에 따라 경고/차단하되 결과를 기록한다. 승인 경비를 물리 삭제하지 않는다. 카드 승인취소는 원거래 참조 별도 행이다.
- 기존 근거: `src/app/api/finance/budget/route.ts`, `src/app/api/finance/cash-flow/forecast/route.ts`, `src/app/api/finance/expenses/route.ts`, `src/app/api/finance/cards/claim/route.ts`.

## 19. 무역 수입·수출

- 테이블: `trade_document`, `letter_of_credit`, `import_shipment`, `customs_declaration`, `landed_cost`, `landed_cost_allocation`.
- 관계: 무역 문서·L/C·선적·통관·입고를 연결하고 관세·운임을 LOT/입고행에 배부한다. 이는 타 ERP “가져오기”와 다른 도메인이다.
- 상태: 무역문서 `DRAFT → UPLOADED → EXTRACTED → CONFIRMED/VOID`; 수입선적 `PLANNED → SHIPPED → CUSTOMS_CLEARED → RECEIVED → SETTLED`.
- 불변식: Incoterms·HS code·환율·원문 파일 해시를 스냅숏한다. 랜디드 코스트 배부 합계는 원가 총액과 일치한다.
- 기존 근거: `src/app/api/trade/documents/route.ts`, `src/app/api/trade/imports/route.ts`, `src/services/trade/imports/importCustomsService.ts`, `src/services/trade/imports/importCostsService.ts`.

## 20. 프로젝트·공수

- 테이블: `project`, `project_member`, `project_task`, `timesheet`.
- 관계: 프로젝트에 조직/고객/구성원/업무를 연결하고 승인 공수를 원가·급여 입력으로 참조한다.
- 상태: 프로젝트 `PLANNED → ACTIVE → ON_HOLD → COMPLETED/CANCELLED`; 공수 `DRAFT → SUBMITTED → APPROVED/REJECTED`.
- 불변식: 종료일은 시작일보다 빠를 수 없다. 승인 공수는 직접 수정하지 않고 정정 제출한다.
- 기존 근거: `src/app/api/projects/route.ts`, `src/services/projects/projectTransitionService.ts`, `src/app/api/hr/wbs-timesheet/route.ts`.

## 21. 인사·근태·휴가·평가·채용·교육·퇴직

- 테이블: `employee`, `employment_contract`, `attendance_event`, `attendance_day`, `shift_pattern`, `shift_assignment`, `leave_policy`, `leave_request`, `leave_ledger`, `evaluation_cycle`, `evaluation`, `job_posting`, `candidate`, `application`, `statutory_education`, `education_registration`, `education_record`, `resignation`, `severance_pay`.
- 관계: 직원/계약/소속 이력에 근태·휴가·교대근무·평가·채용을 연결한다. `shift_pattern`과 `shift_assignment`는 교대근무조 편성 및 일자별 근무조 배정을 관리한다. 법정의무교육은 신청(`education_registration`)과 수료 이력(`education_record`)을 명확히 분리하여 수료 전 신청 상태 저장을 보장한다. `resignation`과 `severance_pay`는 사직/퇴직 신청 및 퇴직금 정산 내역(근속일수·평균임금·정산금)을 관리한다.
- 상태: 직원 `ONBOARDING → ACTIVE → LEAVE/TERMINATED`; 휴가 `DRAFT → SUBMITTED → APPROVED/REJECTED/CANCELLED`; 평가 `DRAFT → IN_REVIEW → FINALIZED`; 평가주기 `ACTIVE → CLOSED`; 지원 `APPLIED → SCREENING → INTERVIEW → OFFERED → HIRED/REJECTED/WITHDRAWN`; 교육신청 `APPLIED → APPROVED/REJECTED/CANCELLED`; 퇴직 `REQUESTED → APPROVED → COMPLETED`; 퇴직금 `DRAFT → CALCULATED → APPROVED → PAID`.
- 불변식: 근무일은 KST `date`, 사건은 `timestamptz`. 휴가 잔액은 추가 전용 원장 합계다. 주민번호 등 고유식별정보는 별도 암호문과 접근감사를 사용한다. 채용 개인정보는 목적 종료/동의기간을 추적한다. 문서 유일키는 `(company_id, tax_unit_id, document_no)`로 관리한다.
- 기존 근거: `src/app/api/hr/attendance/route.ts`, `src/app/api/hr/leave/route.ts`, `src/app/api/hr/evaluations/route.ts`, `src/app/api/hr/recruiting/route.ts`, `board_anti.md:12,20`.

## 22. 급여·원천세·4대보험·연말정산

- 테이블: `pay_component`, `payroll_run`, `payroll_result`, `payroll_result_line`, `insurance_profile`, `insurance_event`, `insurance_ledger`, `withholding_filing`, `year_end_settlement`.
- 관계: 유효기간별 급여항목/요율과 계산 입력 스냅숏으로 급여런을 만들고, 보험 자격·보수월액·회사/근로자 부담 원장과 신고를 연결한다.
- 상태: 급여런 `DRAFT → CALCULATED → REVIEWED → FINALIZED → PAID`; 신고 `DRAFT → VALIDATED → FILED`; 보험사건 `PENDING → REPORTED → ACCEPTED/REJECTED`.
- 불변식: `payroll_result`에 귀속연월(`attribution_month`), 지급일(`payment_date`), 과세합계(`taxable_total_krw`), 비과세합계(`non_taxable_total_krw`), 실명 사원 수령 계좌번호 암호문 스냅숏(`encrypted_bank_account`, bytea)을 보존한다. `payroll_run`, `payroll_result`, `payroll_result_line`은 `FINALIZED` 또는 `PAID` 확정 후 수정 및 삭제가 DB 트리거로 전면 차단된다. 특히 `PAID` 상태로 전환 시 모든 결과행의 계좌 암호문(`encrypted_bank_account`) 존재를 강제 검증한다. `module_closing_lock` 마감월의 급여 작성 및 변경 역시 공통 가드 트리거로 차단된다.
- 기존 근거: `src/app/api/hr/payroll/route.ts`, `src/app/api/hr/withholding/[yearMonth]/route.ts`, `src/app/api/hr/insurance/ledger/route.ts`, `src/app/api/hr/year-end/run/route.ts`.

## 23. 결재

- 테이블: `approval_definition`, `approval_definition_step`, `approval_instance`, `approval_step_instance`, `approval_action`, `approval_delegation`.
- 관계: 버전된 정의에서 실행 인스턴스를 만들고 단계별 순차/병렬 그룹, 대결, 위임, 회수와 당시 조직/금액 조건을 스냅숏한다.
- 상태: 인스턴스 `DRAFT → IN_PROGRESS → APPROVED/REJECTED/WITHDRAWN`; 단계 `WAITING → ACTIVE → APPROVED/REJECTED/SKIPPED/DELEGATED`.
- 불변식: 정의 변경이 진행 중 결재선을 바꾸지 않는다. 모바일 포함 모든 행위는 `approval_action`에 append-only로 남기며, 블록체인식 직전 해시 체인 대신 추가 전용 감사 트리거(수정·삭제 금지)로 무결성을 보장한다. 병렬 단계 완료 조건(ALL/ANY/QUORUM)을 보존한다.
- 기존 근거: `src/app/api/approval/policy/route.ts`, `src/app/api/approval/approve/route.ts`, `src/app/api/approval/proxy-delegate/route.ts`, `src/app/api/approval/verify/route.ts`.

## 24. 그룹웨어·전자문서함·알림

- 테이블: `board`, `board_post`, `calendar_event`, `calendar_participant`, `meeting`, `message_thread`, `message`, `message_read`, `collaboration_task`, `doc_folder`, `doc_document`, `doc_version`, `notification_inbox`, `device_token`, `system_notice`.
- 관계: 게시판·일정·회의·쪽지·협업업무 외에, `doc_folder`·`doc_document`·`doc_version`이 사내 전자문서함의 폴더 트리 및 문서 버전 이력을 관리하고 R2 객체와 연결된다. `notification_inbox`와 `device_token`은 인앱 푸시 및 시스템 알림 수신함과 FCM/APNS 기기 토큰을 관리한다.
- 상태: 게시글 `DRAFT → PUBLISHED → ARCHIVED`; 문서 `DRAFT → ACTIVE → ARCHIVED`; 알림 `UNREAD → READ`.
- 불변식: 공개범위를 RLS와 권한이 함께 확인한다. 전자문서 버전은 추가 전용이며, 기기 토큰은 유효 상태를 유지한다. 문서 유일키는 `(company_id, tax_unit_id, document_no)` 범위를 준수한다.
- 기존 근거: `src/app/api/collaboration/calendar/route.ts`, `src/app/api/collaboration/messenger/send/route.ts`, `src/app/api/collaboration/tasks/route.ts`, `board_anti.md:22,65,73`.

## 25. 내부 헬프데스크

- 테이블: `helpdesk_ticket`, `helpdesk_comment`, `helpdesk_assignment`, `helpdesk_faq`.
- 관계: 사내 요청자는 직원/지점이고 담당조직·SLA·댓글·배정을 연결한다. 고객 A/S 테이블과 섞지 않는다.
- 상태: `OPEN → ASSIGNED → IN_PROGRESS → RESOLVED → CLOSED`, 필요 시 `REOPENED`.
- 불변식: 티켓 번호는 회사별 순번이며 지점 범위를 fail-closed한다. SLA 시각과 상태 변경 이력을 삭제하지 않는다.
- 기존 근거: `src/app/api/helpdesk/tickets/route.ts`, `src/app/api/helpdesk/tickets/[id]/assign/route.ts`, `src/app/api/helpdesk/faq/route.ts`.

## 26. 고객 A/S·보증

- 테이블: `warranty_contract`, `service_ticket`, `service_visit`, `service_part_usage`, `service_charge`.
- 관계: 고객·납품 품목·시리얼·보증계약에 방문수리, 기사, 사용 부품 수불, 청구를 연결한다.
- 상태: `RECEIVED → TRIAGED → ASSIGNED → IN_SERVICE → COMPLETED → CLOSED/CANCELLED`.
- 불변식: 보증 판정 근거와 접수 당시 시리얼/납품을 스냅숏한다. 부품 사용은 재고 이동을 만들고 중복 차감하지 않는다. 내부 헬프데스크 권한을 재사용하지 않는다.
- 기존 근거: `src/app/api/service/tickets/route.ts`, `src/app/api/service/tickets/[id]/parts/route.ts`, `src/app/api/service/warranty/route.ts`, `src/services/service/ticketLifecycleService.ts`.

## 27. 렌탈

- 테이블: `rental_asset`, `rental_contract`, `rental_billing_schedule`, `rental_invoice_link`, `rental_deposit`.
- 관계: 렌탈 개체/시리얼과 고객 계약, 보증금, 주기 청구, 실제 송장을 연결한다.
- 상태: 계약 `DRAFT → ACTIVE → SUSPENDED → TERMINATED/EXPIRED`; 청구 `SCHEDULED → GENERATED → PAID/VOID`.
- 불변식: 동일 렌탈 개체의 활성 계약 기간은 겹치지 않는다. 같은 청구일/계약의 중복 생성은 멱등키로 막는다. 보증금 수납·반환은 원장과 연결한다.
- 기존 근거: `src/app/api/rental/contracts/route.ts`, `src/app/api/rental/contracts/[id]/transition/route.ts`, `src/app/api/rental/cron/billing/route.ts`.

## 28. 환경안전(EHS)

- 테이블: `ehs_incident`, `ehs_risk`, `ehs_inspection`, `ehs_review`, `ehs_action`.
- 관계: 지점/설비의 사고·위험성 평가·점검·검토와 시정조치를 연결한다.
- 상태: 사고 `REPORTED → INVESTIGATING → ACTION_REQUIRED → CLOSED`; 위험 `IDENTIFIED → ASSESSED → MITIGATING → ACCEPTED/CLOSED`.
- 불변식: 심각도·발생시각·지점은 종결 후 불변이며 재개는 감사한다. 시정조치 완료 전 검토를 닫지 않는다.
- 기존 근거: `src/app/api/ehs/incidents/route.ts`, `src/app/api/ehs/risks/route.ts`, `src/app/api/ehs/inspections/route.ts`, `src/app/api/ehs/reviews/route.ts`.

## 29. 구독·결제·좌석·토큰·쿠폰

- 테이블: `billing_account`, `plan_version`, `subscription`, `entitlement`, `seat_assignment`, `subscription_invoice`, `payment`, `refund`, `token_ledger`, `coupon`, `coupon_redemption`, `token_hold`, `token_refund_request`.
- 관계: 회사의 청구계정에 플랜 버전·권리·좌석·송장·결제/환불을 연결하고, 쿠폰 발행·할인 프로모션 관리(`coupon`, `coupon_redemption`) 및 AI 토큰 예치(`token_hold`)와 환불 요청(`token_refund_request`)을 통합 관리한다.
- 상태: 구독 `TRIAL → ACTIVE → PAST_DUE → SUSPENDED → CANCELLED/EXPIRED`; 결제 `PENDING → PAID/FAILED → PARTIALLY_REFUNDED/REFUNDED`; 토큰보류 `HELD → COMMITTED/RELEASED`; 토큰환불 `REQUESTED → APPROVED/REJECTED → PROCESSED`.
- 불변식: 갱신이 권리·좌석·토큰을 중복 초기화하지 않는다. 결제 웹훅/토큰 지급은 공급자 이벤트키로 멱등이다. D12에 따라 자동 세금계산서 시작일은 첫 유료 결제 직전 별도 확정한다.
- 기존 근거: `src/app/api/billing/payments/route.ts`, `apps/admin/src/app/api/admin/update-subscription/route.ts`, `apps/admin/src/app/api/portone/webhook/route.ts`, `src/services/tokens/tokenLedger.ts`, `board_anti.md:26,45`.

## 30. AI

- 테이블: `ai_policy`, `ai_interaction`, `ai_feedback`, `ai_usage_ledger`.
- 관계: 회사별 opt-in 정책·허용 목적/모델에 상호작용, redaction 결과, 피드백, 비용/토큰 원장을 연결한다.
- 상태: 상호작용 `RECEIVED → REDACTED → SENT → COMPLETED/FAILED`; 정책은 버전/유효기간으로 교체한다.
- 불변식: 학습 사용 기본값은 금지, 급여·고유식별정보 등 민감자료는 외부 전송 전 차단/비식별한다. 프롬프트 원문 저장 여부는 회사 설정(`ai_policy.save_prompt`, 기본 false)에 따르며, 허용 시에만 암호화 저장한다.
- 기존 근거: `src/app/api/ai/advanced/route.ts`, `src/app/api/ai/usage/route.ts`, `src/app/api/ai/feedback/route.ts`, `apps/admin/src/app/api/admin/ai-policy-defaults/route.ts`.

## 31. 고객 포털·EDI

- 테이블: `portal_principal`, `portal_invite`, `portal_document_access`, `edi_partner`, `edi_item_map`, `edi_document`, `edi_acknowledgement`.
- 관계: 내부 직원과 분리한 포털 주체를 거래처에 연결하고 공개 문서 범위/만료를 둔다. EDI 파트너·품목매핑·스키마버전·ACK/재전송을 보존한다.
- 상태: 초대 `PENDING → ACCEPTED/EXPIRED/REVOKED`; EDI 문서 `RECEIVED/QUEUED → VALIDATED → PROCESSED/ACKED/FAILED`.
- 불변식: 포털은 내부 원가·타 고객 자료에 접근할 수 없다. 문서 공개상태와 RLS가 모두 허용해야 한다. 파트너 메시지키 중복을 막는다.
- 기존 근거: `src/app/api/portal/orders/route.ts`, `src/app/api/sales/portal-users/route.ts`, `src/services/scm/edi/ediDocumentService.ts`, `src/services/portal/portalLogin.ts`.

## 32. 범용 타 ERP 가져오기 및 OCR

- 테이블: `import_preset`, `import_job`, `import_mapping`, `import_row`, `import_reconciliation`, `import_rollback`, `ocr_extraction_log`.
- 관계: R2 원본 파일 → 제품별 프리셋/열 매핑 버전 → 행 검증/미리보기 → 대상 업무행 → 대사 → 전체 되돌리기를 연결한다. `ocr_extraction_log`는 명함·영수증·세금계산서의 OCR 원본 텍스트 추출 이력과 신뢰도 점수를 보존한다.
- 상태: `UPLOADED → MAPPED → VALIDATING → PREVIEW_READY → IMPORTING → PARTIAL/COMPLETED/FAILED → ROLLED_BACK`.
- 불변식: 원천시스템+원천키+대상종류를 멱등키로 사용한다. 행 오류는 다른 행 성공을 숨기지 않으며 부분 실패만 재실행할 수 있다. 롤백은 이 작업이 만든 행/정정만 대상으로 하고 감사·원장을 물리 삭제하지 않는다.
- 기존 근거: `src/app/api/inventory/excel-import/route.ts`, `src/app/api/sync/universal/route.ts`, `src/services/sales/salesOrderImport.ts`, `src/app/api/crm/ocr/business-card/route.ts`, `board_anti.md:87`.

## 33. 파일·R2 메타데이터

- 테이블: `file_object`, `file_upload_session`, `file_link`, `file_gc_job`.
- 관계: R2 랜덤 object key의 메타데이터와 업무 소유자 링크를 분리한다. 업로드 세션이 완료된 뒤에만 연결하고, 링크가 없는 객체는 보존정책 확인 후 GC 후보가 된다.
- 상태: 파일 `PENDING_UPLOAD → AVAILABLE → QUARANTINED → RETENTION_LOCKED → PURGE_PENDING → PURGED`.
- 불변식: object key·해시·크기·MIME은 완료 후 불변이다. 다운로드는 권한 확인 뒤 짧은 서명 URL만 발급한다. DB 롤백 때 생긴 고아와 R2 삭제 실패를 재시도한다.
- 기존 근거: `src/app/api/assets/upload-url/route.ts`, `src/app/api/storage/offline-file/route.ts`, `src/app/api/apply/upload-url/route.ts`.

## 34. 외부연동·outbox·예약작업

- 테이블: `outbox_event`, `integration_endpoint`, `integration_delivery`, `scheduled_job`, `job_run`.
- 관계: 업무 트랜잭션이 같은 DB에 outbox를 쓰고 예약 실행기가 팝빌·포트원·홈택스·알림·웹훅으로 전달한다. 전자세금계산서 전송 시도도 outbox 이벤트와 연결된다.
- 상태: outbox `PENDING → LEASED → DELIVERED`, 실패 시 `RETRY → DEAD`; 작업 `SCHEDULED → RUNNING → SUCCEEDED/FAILED`.
- 불변식: `company_id + topic + dedupe_key`는 유일하다. lease 만료 뒤 재수행 가능하고 소비자는 멱등이다. 외부 HTTP를 업무 트랜잭션 안에서 직접 호출하지 않는다.
- 기존 근거: `apps/admin/src/app/api/portone/webhook/route.ts`, `src/app/api/finance/tax/provider-status/route.ts`, `apps/admin/src/app/api/admin/dlq/route.ts`, `vercel.json`(기존 예약작업 목록).

## 35. 실시간 변경 신호

- 테이블: `realtime_signal`.
- 관계: 커밋된 업무 변경이 outbox와 함께 자원 종류·ID·버전만 기록되고 Supabase Broadcast 발행기가 전달한다. 수신자는 Postgres를 재조회한다.
- 상태: `PENDING → PUBLISHED/FAILED`, 실패는 재시도.
- 불변식: 신호에 업무 데이터·PII를 넣지 않는다. 회사 채널과 이벤트 버전을 강제하고, 재연결/누락 시 전체 재조회로 회복한다. LISTEN/NOTIFY와 세션 상태를 사용하지 않는다.
- 기존 근거: `src/hooks/useRealtimePresence.ts`, 기존 Firestore 리스너는 범위 근거일 뿐 새 원장/전송 수단이 아니다.

## 36. 대리접속

- 테이블: `impersonation_approval`, `impersonation_session`, `impersonation_action`.
- 관계: 고객 승인코드 검증과 관리자 MFA 재확인 뒤 시간 제한 세션을 만들고, 실제 행위자/대상 사용자·회사·허용 리소스를 모든 행위에 연결한다. (도메인 구조 완성 유지)
- 상태: 승인 `PENDING → APPROVED/EXPIRED/REVOKED`; 세션 `PENDING_MFA → ACTIVE → ENDED/EXPIRED/REVOKED`.
- 불변식: 읽기 전용 허용 목록만 접근하며 급여·주민번호·계좌·키 등 민감 경로는 차단한다. UI 배너를 위한 활성 세션 정보를 제공하고, 대리접속 자체와 각 조회를 append-only 감사한다.
- 기존 근거: `apps/admin/src/app/api/admin/impersonation/start/route.ts`, `apps/admin/src/app/api/admin/impersonation/end/route.ts`, `src/lib/impersonation/impersonationPolicy.ts`.

## 37. 감사·접속 기록

- 테이블: `audit_event`, `access_log`.
- 관계: 업무 테이블 쓰기 사건은 공통 감사 트리거(`audit_mutation`)를 통해 동일 트랜잭션에서 행위자·대행자·회사·대상·변경 전후 요약(`diff_summary`)·`begin_request`의 요청 ID(`request_id`)를 기록하고, 접속/반출/민감조회는 별도 접속기록으로 남긴다. 블록체인식 직전 해시 체인 및 외부 앵커(`audit_anchor`)는 제거하고, 추가 전용(Append-only) 테이블과 UPDATE/DELETE 차단 DB 트리거로 무결성을 보장한다.
- 상태: append-only. 검토 표시는 원기록 수정이 아니라 별도 감사 사건이다.
- 불변식: 민감 원문과 전체 요청 본문을 로그에 넣지 않는다. 접속기록은 생성일부터 2년 기본 보존한다. 업무 테이블 변경 시 감사 행이 반드시 같은 트랜잭션에서 작성되어야 하며, 감사 쓰기 실패 시 전체 업무 쓰기가 롤백(fail-closed)된다. `cobil_app` 롤은 감사 테이블에 대한 DELETE/TRUNCATE/UPDATE 권한이 없다.
- 기존 근거: `src/app/api/audit/worm/route.ts`, `src/app/api/audit/access-logs/route.ts`, `src/lib/audit/wormLogger.ts`, `apps/admin/src/app/api/admin/audit-log/route.ts`.

## 38. 백업 및 복구 검증

- 테이블: `backup_run`, `restore_drill`.
- 관계: 일일 자동 스냅샷 및 수동 백업 실행 결과를 `backup_run`에 보존하고, 정기 복구 모의훈련 및 데이터 정합성 검증 결과를 `restore_drill`에 보존한다.
- 상태: 백업 `IN_PROGRESS → SUCCESS/FAILED`; 복구훈련 `IN_PROGRESS → SUCCESS/FAILED`.
- 불변식: 백업 메타데이터(스냅샷 크기, 체크섬, R2/GCS 객체 키)를 불변 기록하며, 복구훈련은 대상 환경·복구 행 수·소요 시간·검증 보고서를 감사용으로 영구 보존한다.
- 기존 근거: `00_ADR.md:16(D8)`, `board_anti.md:29`.

## 39. 보존·반출·법적보존·파기

- 테이블: `retention_policy`, `legal_hold`, `data_export_job`, `destruction_job`, `destruction_item`.
- 관계: 데이터 분류별 정책에 법적보존을 우선 적용하고, 해지 고객 반출 뒤 파기 작업이 대상 행/R2 객체를 목록화·검증·실행·기록한다.
- 상태: 반출 `REQUESTED → RUNNING → READY → DOWNLOADED/EXPIRED`; 파기 워크플로는 4단계: `REQUESTED(요청) → APPROVED(승인) → EXECUTING(실행) → COMPLETED(기록)`, hold 존재 시 `BLOCKED`.
- 불변식: 전표·증빙은 관련 신고기한 후 5년, 상업장부는 폐쇄 후 10년, 근로자료는 종류별 최소 3년, 접속기록은 2년을 기본값으로 하되 법 적용/기산점 미확인은 `OPEN`으로 남긴다. 물리 삭제는 보존기간 경과·반출 조건·legal hold 해제·4단계 워크플로우를 거친 파기 작업만 수행한다.
- 기존 근거: `src/lib/retention/purgePolicy.ts`, `src/app/api/cron/company-purge/route.ts`, `src/app/api/export/route.ts`.

## 40. 열린 항목

- OPEN: 상법상 전표 보존 기산점, 전자세금계산서 전송 단서, 급여 보존 상한은 세무사 확인 후 `retention_policy` 유효 버전으로 확정한다.
- OPEN: Hyperdrive 트랜잭션 풀링에서 `set_config(..., true)` 회사/지점 컨텍스트와 RLS의 실제 잔류 여부를 로컬 Postgres+실제 HTTP 시험으로 검증한다. 검증 전 DB owner/service-role 우회 연결을 업무 API에 허용하지 않는다.
- OPEN: 네이버 OIDC 제공 방식과 Workers 번들/CPU 제약은 인증·가져오기 실행기 시험으로 닫되 스키마 범위를 줄이지 않는다.
