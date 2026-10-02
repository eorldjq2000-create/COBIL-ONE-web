1. **치명 — [SPEC.md:83](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:83) — 문제:** 출하 문서에는 반올림 전 공급가가 저장되지만([shipments/route.ts:124](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:124), [shipments/route.ts:172](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:172)), 원장은 `Math.round` 후 저장한다([clientLedger.ts:10](A:/안티그래비티/코빌원/MY-DB/src/services/sales/clientLedger.ts:10)). 출하 값을 기준으로 반품하면 원장과 정확히 상계되지 않는다. — **고칠 문장:** “반품 금액의 최종 원본은 `SALE_{shipmentId}`의 `supply_amount`·`vat`로 한다. 출하 값은 품목별 배분에만 사용하며 누적 반품액은 SALE 원장 금액을 초과할 수 없다.”

2. **치명 — [SPEC.md:84](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:84) — 문제:** VAT 보정을 ‘출하 전체가 전량 반품될 때’만 하면, 한 품목을 여러 번 나눠 전량 반품하고 다른 품목을 남긴 경우 행별 `floor` 차액이 영구히 남는다. — **고칠 문장:** “품목별 이번 VAT는 `floor((기반품수량+이번수량)×단가×0.1)-floor(기반품수량×단가×0.1)`로 계산한다. 이 누적 차액 보정은 출하 전체가 아니라 각 품목의 매 반품마다 적용한다.”

3. **치명 — [SPEC.md:69](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:69), [SPEC.md:88](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:88) — 문제:** 반품 시점의 구독·전기 모드로 전표를 만들면, 원 매출전표가 DRAFT인데 반품전표는 POSTED가 되거나, 구독 만료 후 원 매출전표만 남는 비대칭이 생긴다. — **고칠 문장:** “반품전표 생성 여부와 상태는 현재 구독 상태가 아니라 원 매출전표의 존재와 상태로 결정한다. 원 전표가 DRAFT면 DRAFT, POSTED면 월마감 검사 후 POSTED로 역분개하며, 원 전표가 없으면 반품전표도 만들지 않는다.”

4. **치명 — [SPEC.md:68](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:68) — 문제:** 재입고 대상을 문서 ID→SKU→품명으로 다시 탐색하면 동명·중복 SKU·품명 변경 때 다른 재고를 올릴 수 있다. 실제 출하는 최종 매칭된 재고 문서 ID를 출하 품목에 저장하지 않는다([shipments/route.ts:138](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:138), [shipments/route.ts:170](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:170)). — **고칠 문장:** “신규 출하는 각 품목에 확정된 `inventory_item_id`를 저장하고 반품은 그 ID만 사용한다. 기존 출하는 후보가 정확히 1개임을 증명하지 못하면 `RESTOCK_TARGET_MISSING`으로 거부한다.”

5. **치명 — [SPEC.md:33](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:33), [SPEC.md:65](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:65) — 문제:** 출하의 `branch_id`를 신뢰하지만 현재 출하 API는 본문의 `branchId`를 그대로 저장하고 원장에도 사용한다([shipments/route.ts:40](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:40), [shipments/route.ts:169](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:169), [shipments/route.ts:177](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:177)). 조작된 지점 값이 반품 권한과 원장 격리를 오염시킨다. — **고칠 문장:** “반품 시 `shipment.branch_id`와 `SalesOrders.branch_id`의 일치를 검증하고 불일치하면 409로 거부한다. 권한·원장 지점은 검증된 수주의 `branch_id`만 사용한다.”

6. **치명 — [SPEC.md:63](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:63) — 문제:** 멱등키 재사용 판정이 `shipment_id`만 비교한다. 같은 출하에서 품목·수량·사유·재입고 여부를 바꿔 같은 키로 보내면 이전 처리를 새 요청의 성공처럼 반환한다. — **고칠 문장:** “정규화한 `shipmentId·정렬된 items·reason_code·memo·restock`의 요청 해시를 저장한다. 동일 키의 해시가 다르면 `IDEMPOTENCY_KEY_REUSED`를 반환하고, 같을 때만 기존 결과를 반환한다.”

7. **치명 — [SPEC.md:72](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:72) — 문제:** 수주 품목의 `shipped_qty -= qty` 전에 현재 수주와 출하 품목의 대응 및 하한을 검증하지 않는다. 레거시 불일치나 다른 정정 경로가 있으면 음수 출하량·과다 잔량이 저장된다. — **고칠 문장:** “쓰기 전에 각 반품 품목이 수주 품목과 유일하게 대응하고 `shipped_qty ≥ 반품수량`, `0 ≤ 새 shipped_qty ≤ 주문수량`, `새 remaining_qty = 주문수량-새 shipped_qty`임을 검증하며 하나라도 어기면 409로 전체 롤백한다.”

8. **중요 — [SPEC.md:69](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:69) — 문제:** 구독 조회 실패 처리 계약이 없다. 기존 출하 코드는 예외를 빈 `catch`로 삼켜 회계 미구독으로 간주하므로([shipments/route.ts:47](A:/안티그래비티/코빌원/MY-DB/src/app/api/logistics/shipments/route.ts:47)), 같은 패턴을 따르면 일시 장애 때 전표·월마감 검사가 빠진다. — **고칠 문장:** “`checkModuleEntitlement` 조회 예외는 미구독으로 간주하지 않고 503으로 실패시킨다. 구독 판정이 확정되지 않으면 반품 트랜잭션을 시작하지 않는다.”

9. **중요 — [SPEC.md:45](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:45), [SPEC.md:98](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:98) — 문제:** 빈 `branch_id`는 비본사 사용자에게도 노출된다. 미수 API는 지점 값이 있을 때만 불일치를 차단하고([receivables/route.ts:58](A:/안티그래비티/코빌원/MY-DB/src/app/api/sales/receivables/route.ts:58)), 규칙도 `null` 지점을 허용한다([firestore.rules:151](A:/안티그래비티/코빌원/MY-DB/firestore.rules:151)). — **고칠 문장:** “지점 귀속 거래의 `branch_id`는 비어 있을 수 없다. 비전사 범위 사용자는 빈 지점 문서를 조회할 수 없으며, 반품 생성 시 빈 지점이면 409로 거부한다.”

10. **중요 — [SPEC.md:98](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:98) — 문제:** GET 권한이 ‘같은 인증’으로만 적혀 있어 같은 회사·지점의 생산/인사 사용자도 반품 금액을 볼 수 있다. 현재 미수 API와 규칙도 영업 조회 권한을 검사하지 않는다([receivables/route.ts:24](A:/안티그래비티/코빌원/MY-DB/src/app/api/sales/receivables/route.ts:24), [firestore.rules:731](A:/안티그래비티/코빌원/MY-DB/firestore.rules:731)). — **고칠 문장:** “GET은 master/admin 또는 `canViewSales`/`canWriteSales` 보유자만 허용한 뒤 회사·지점 범위를 추가 검사한다.”

11. **중요 — [SPEC.md:63](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:63) — 문제:** 멱등 문서를 발견하면 출하·지점 검사 전에 즉시 반환한다. 최초 처리 후 사용자의 지점 권한이 회수돼도 키를 알면 기존 반품 결과를 조회할 수 있다. — **고칠 문장:** “멱등 재응답에도 저장된 `branch_id`를 기준으로 현재 지점 권한을 재검증한다. 권한 확인 전에는 기존 결과의 존재나 내용을 반환하지 않는다.”

12. **중요 — [SPEC.md:74](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:74) — 문제:** 예시 호출에는 `logWORMEvent`의 필수 `company_code`·`operator_uid`가 빠져 있고([wormLogger.ts:4](A:/안티그래비티/코빌원/MY-DB/src/lib/audit/wormLogger.ts:4)), 감사 실패를 로그만 남기면 영구적인 감사 공백이 생긴다. WORM은 별도 트랜잭션이라 원 거래와 원자적이지 않다([wormLogger.ts:52](A:/안티그래비티/코빌원/MY-DB/src/lib/audit/wormLogger.ts:52)). — **고칠 문장:** “반품 트랜잭션 안에 `AuditOutbox/{returnId}`를 함께 생성하고, 성공 후 `company_code`와 `operator_uid`를 포함해 WORM 기록을 시도한다. 실패한 outbox는 재처리하며 완료 전까지 삭제하지 않는다.”

13. **중요 — [SPEC.md:32](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:32) — 문제:** `SR-YYYYMMDD-NNNN`의 생성·유일성·동시성 계약이 없다. 랜덤 4자리나 현재 건수+1 방식이면 동시 반품에서 번호가 충돌한다. — **고칠 문장:** “`return_no`는 회사·KST 날짜별 카운터 문서를 같은 트랜잭션에서 읽고 증가시켜 생성하며, 카운터 문서 충돌은 Firestore 재시도로 직렬화한다.”

14. **중요 — [SPEC.md:58](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:58) — 문제:** `shipmentId`·`item_id` 길이, 품목 개수, 본문 크기 상한이 없다. 인증 사용자가 거대한 배열을 보내 트랜잭션 읽기·쿼리·쓰기 한도를 소진시킬 수 있다. — **고칠 문장:** “`shipmentId`와 `item_id`는 1~128자, `items`는 1~100개로 제한하고 알 수 없는 필드를 거부한다. 한도를 넘으면 트랜잭션 전에 400을 반환한다.”

15. **중요 — [WIREFRAME.md:38](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:38), [WIREFRAME.md:39](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:39) — 문제:** 권한 없는 사용자의 재입고 체크박스를 비활성화하지만, 사유 기본값에 따라 이미 체크된 채 비활성화될 수 있다. 사용자는 해제할 수 없고 서버에서는 403이 난다. — **고칠 문장:** “`canManageWarehouse`가 없으면 `restock` 값을 먼저 `false`로 강제한 뒤 체크박스를 비활성화하며, 사유 변경도 이를 다시 켜지 못한다.”

16. **중요 — [WIREFRAME.md:12](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:12) — 문제:** 버튼 조건에서 출하 상태와 `sales_order_id`를 누락해, SPEC상 반품 불가인 SCM 출하에도 버튼이 나타난다. FLOW 9행 및 SPEC 79행과 모순된다. — **고칠 문장:** “반품 버튼은 `canWriteSales`이고, `status ∈ {SHIPPED, PARTIAL_SHIPPED}`이며, `sales_order_id`가 있고, `return_status != FULL`인 경우에만 표시한다.”

17. **중요 — [WIREFRAME.md:50](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:50), [WIREFRAME.md:51](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:51) — 문제:** 완료 화면은 전표 생성 여부와 새 수주 상태·잔량을 표시하지만 SPEC 응답에는 해당 필드가 없다([SPEC.md:76](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:76)). — **고칠 문장:** “201/200 응답에 `journalCreated`, `salesOrderStatus`, `remainingQtyByItem`을 포함하고 W2는 응답값만 표시한다. 제공하지 않으면 해당 문구를 W2에서 제거한다.”

18. **경미 — [SPEC.md:98](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:98) — 문제:** `created_at`의 JSON 형식과 `shipment_id + created_at desc` 조회 인덱스가 정의되지 않았다. Admin SDK Timestamp가 그대로 노출되면 UI 날짜 처리가 깨지고 복합 인덱스 누락 시 GET이 운영에서 실패할 수 있다. — **고칠 문장:** “GET은 `created_at`을 ISO 8601 문자열로 변환해 반환하며, `SalesReturns(shipment_id ASC, created_at DESC)` 복합 인덱스를 배포 목록과 테스트에 포함한다.”

파일은 수정하지 않았습니다. 작업 트리에는 기존 `PLAN.md` 수정과 다수 미추적 파일이 있었으며, 대상 설계 폴더 자체도 이미 미추적 상태였습니다.
10. **중요 — [SPEC.md:98](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:98) — 문제:** GET 권한이 ‘같은 인증’으로만 적혀 있어 같은 회사·지점의 생산/인사 사용자도 반품 금액을 볼 수 있다. 현재 미수 API와 규칙도 영업 조회 권한을 검사하지 않는다([receivables/route.ts:24](A:/안티그래비티/코빌원/MY-DB/src/app/api/sales/receivables/route.ts:24), [firestore.rules:731](A:/안티그래비티/코빌원/MY-DB/firestore.rules:731)). — **고칠 문장:** “GET은 master/admin 또는 `canViewSales`/`canWriteSales` 보유자만 허용한 뒤 회사·지점 범위를 추가 검사한다.”

11. **중요 — [SPEC.md:63](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:63) — 문제:** 멱등 문서를 발견하면 출하·지점 검사 전에 즉시 반환한다. 최초 처리 후 사용자의 지점 권한이 회수돼도 키를 알면 기존 반품 결과를 조회할 수 있다. — **고칠 문장:** “멱등 재응답에도 저장된 `branch_id`를 기준으로 현재 지점 권한을 재검증한다. 권한 확인 전에는 기존 결과의 존재나 내용을 반환하지 않는다.”

12. **중요 — [SPEC.md:74](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:74) — 문제:** 예시 호출에는 `logWORMEvent`의 필수 `company_code`·`operator_uid`가 빠져 있고([wormLogger.ts:4](A:/안티그래비티/코빌원/MY-DB/src/lib/audit/wormLogger.ts:4)), 감사 실패를 로그만 남기면 영구적인 감사 공백이 생긴다. WORM은 별도 트랜잭션이라 원 거래와 원자적이지 않다([wormLogger.ts:52](A:/안티그래비티/코빌원/MY-DB/src/lib/audit/wormLogger.ts:52)). — **고칠 문장:** “반품 트랜잭션 안에 `AuditOutbox/{returnId}`를 함께 생성하고, 성공 후 `company_code`와 `operator_uid`를 포함해 WORM 기록을 시도한다. 실패한 outbox는 재처리하며 완료 전까지 삭제하지 않는다.”

13. **중요 — [SPEC.md:32](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:32) — 문제:** `SR-YYYYMMDD-NNNN`의 생성·유일성·동시성 계약이 없다. 랜덤 4자리나 현재 건수+1 방식이면 동시 반품에서 번호가 충돌한다. — **고칠 문장:** “`return_no`는 회사·KST 날짜별 카운터 문서를 같은 트랜잭션에서 읽고 증가시켜 생성하며, 카운터 문서 충돌은 Firestore 재시도로 직렬화한다.”

14. **중요 — [SPEC.md:58](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:58) — 문제:** `shipmentId`·`item_id` 길이, 품목 개수, 본문 크기 상한이 없다. 인증 사용자가 거대한 배열을 보내 트랜잭션 읽기·쿼리·쓰기 한도를 소진시킬 수 있다. — **고칠 문장:** “`shipmentId`와 `item_id`는 1~128자, `items`는 1~100개로 제한하고 알 수 없는 필드를 거부한다. 한도를 넘으면 트랜잭션 전에 400을 반환한다.”

15. **중요 — [WIREFRAME.md:38](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:38), [WIREFRAME.md:39](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:39) — 문제:** 권한 없는 사용자의 재입고 체크박스를 비활성화하지만, 사유 기본값에 따라 이미 체크된 채 비활성화될 수 있다. 사용자는 해제할 수 없고 서버에서는 403이 난다. — **고칠 문장:** “`canManageWarehouse`가 없으면 `restock` 값을 먼저 `false`로 강제한 뒤 체크박스를 비활성화하며, 사유 변경도 이를 다시 켜지 못한다.”

16. **중요 — [WIREFRAME.md:12](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:12) — 문제:** 버튼 조건에서 출하 상태와 `sales_order_id`를 누락해, SPEC상 반품 불가인 SCM 출하에도 버튼이 나타난다. FLOW 9행 및 SPEC 79행과 모순된다. — **고칠 문장:** “반품 버튼은 `canWriteSales`이고, `status ∈ {SHIPPED, PARTIAL_SHIPPED}`이며, `sales_order_id`가 있고, `return_status != FULL`인 경우에만 표시한다.”

17. **중요 — [WIREFRAME.md:50](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:50), [WIREFRAME.md:51](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/WIREFRAME.md:51) — 문제:** 완료 화면은 전표 생성 여부와 새 수주 상태·잔량을 표시하지만 SPEC 응답에는 해당 필드가 없다([SPEC.md:76](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:76)). — **고칠 문장:** “201/200 응답에 `journalCreated`, `salesOrderStatus`, `remainingQtyByItem`을 포함하고 W2는 응답값만 표시한다. 제공하지 않으면 해당 문구를 W2에서 제거한다.”

18. **경미 — [SPEC.md:98](A:/안티그래비티/코빌원/MY-DB/docs/design/sales-returns/SPEC.md:98) — 문제:** `created_at`의 JSON 형식과 `shipment_id + created_at desc` 조회 인덱스가 정의되지 않았다. Admin SDK Timestamp가 그대로 노출되면 UI 날짜 처리가 깨지고 복합 인덱스 누락 시 GET이 운영에서 실패할 수 있다. — **고칠 문장:** “GET은 `created_at`을 ISO 8601 문자열로 변환해 반환하며, `SalesReturns(shipment_id ASC, created_at DESC)` 복합 인덱스를 배포 목록과 테스트에 포함한다.”

