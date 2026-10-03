# SPEC — 거래처별 단가표

## 0. 현황 (2026-10-03 코드 조사, 읽기 전용) — 경로는 `src/` 기준

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 수주 단가 출처 | 마스터 가격 맵: `listCompanyItems`로 전 창고 품목을 읽어 `id`·`sku_code`로 매핑. **먼저 읽은 문서가 이긴다**(같은 SKU가 여러 창고에 다른 price면 순서에 따라 달라짐) | `sales.service.ts:70-77`, `lib/inventory/companyItems.ts:11-12` |
| 단가 판정 | 간이 품목(`item_id` null)=요청 가격, 일반 직원이면 승인 대기. 마스터 품목=마스터가, 요청값이 다르면 대표/admin/`MANAGER`만 즉시, 그 외 승인 대기 | `sales.service.ts:107-123` |
| 금액 계산 | 줄 공급가 `floor(price×qty)`, VAT `floor(공급가×0.1)`, 합계 서버 계산. 신용 한도 검사는 계산 뒤 | `sales.service.ts:125-127,152-170` |
| 입력 스키마 | `price` 정수 선택, `quantity` 양의 정수, `item_id` null 허용. 알 수 없는 키는 zod가 버린다 | `validators/scm.schema.ts:3-10` |
| 수주 상태 | 승인 필요면 `PENDING_PRICE_APPROVAL`, 아니면 `PENDING` | `sales.service.ts:185` |
| 승인 흐름 | 화면은 `/api/trade/pipeline`으로 승인. 가격 승인 단계는 `canApprovePrice` 옵션(미전달) 또는 role 로 판정 | `components/sales/OrderApprovalsTab.tsx:53`, `services/scm-pipeline.service.ts:62-70` |
| **role 'MANAGER'는 실존하지 않음** | role 타입은 master/staff/personal/admin. 그래서 가격 변경·승인 면제는 사실상 master/admin뿐 | `contexts/auth/types.ts:39`, `sales.service.ts:111,116` |
| 승인 게이트 불일치 | 화면은 `canApproveOrders`로 버튼을 열지만 서버는 role master/admin/MANAGER만 통과 → 부장 직급도 403. `canApprovePrice` 미전달 | `app/api/trade/pipeline/route.ts:23-28,39` |
| 죽은 승인 경로 | `/api/sales/orders/approve`는 `Orders`(구 컬렉션)만 갱신, 수주는 `SalesOrders` | `app/api/sales/orders/approve/route.ts:33` |
| 수주 API 권한 | 로그인+모듈 게이트만. `canWriteSales` 검사 없음 | `app/api/trade/sales-orders/route.ts:8-47` |
| 거래처 | `Clients` 문서: client_name·contact·email·warehouse_ids·credit_limit·company_code. 클라이언트 목록은 최대 100(규칙 `limit<=100`) | `app/api/scm/clients/route.ts:49-57`, `firestore.rules:468-471`, `hooks/useSalesOrders.ts:50` |
| 신용 한도 변경 권한 | master/admin 또는 rank≥80 | `sales.service.ts:43-50`, `app/api/scm/clients/[id]/route.ts:36-43` |
| 기존 단가 컬렉션 | `PriceContracts`=**구매** 공급사 계약. 쓰기에 권한 검사 없음(모듈만) | `app/api/scm/price-master/route.ts:52-60`, `firestore.rules:725-727` |
| 견적 화면 | `PriceContracts`를 거래처 단가로 재사용(`vendor_id`와 비교). 견적 저장 본문에 `client_id` 안 보냄 | `app/[lang]/orders/quotations/page.tsx:68,91-95,178-190` |
| 견적→수주 | 견적 줄의 단가를 그대로 복사, 마스터·단가표 미조회 | `app/api/trade/quotations/[id]/convert-to-order/route.ts:68-86` |
| 등급 할인 | `calculateTieredPrice` 호출처 없음(테스트만) | `lib/sales/priceBookEngine.ts:17`, `app/api/sales/sales-enterprise.test.ts:3` |
| 현재 수주 입력 | 영업 탭은 한 줄(수량 1, 금액 직접 입력) | `hooks/sales/useSalesOrderActions.ts:24-40` |
| 서버 모듈 게이트 | `/api/sales` 접두어는 sales 또는 scm 구독이면 통과 → 새 API 자동 포함 | `lib/subscription/apiModuleGate.ts:47`, `lib/api-auth.ts:7` |
| 엑셀 유틸 | `safeCell`(= + - @ 탭 CR 접두), 서버 파서 `worksheetToJson`, 파일·매직바이트·행수 검증, 클라이언트 `downloadWorkbook` | `lib/excel/safeCell.ts:5-22`, `lib/excel/exceljsRead.ts:66-132`, `lib/excelValidation.ts:1-10,39,62` |
| 재고 가져오기 구조 | FormData, `mode=preview|commit`, 시트 최대 20, 행 최대 10000 | `app/api/inventory/excel-import/route.ts:36,50-59,79-81,105` |
| 엑셀 엔진 | 클라이언트는 CDN 스크립트로 ExcelJS 로드 | `lib/excel/excelEngine.ts:8` |
| 날짜 | `toKstDateString()` | `lib/kst.ts:35` |

## 1. 데이터 모델 (새 인덱스 0, 규칙 변경 0)

**`Companies/{cc}/ClientPrices/{priceId}`** — `priceId = enc(client_id) + '|' + enc(item_key)` (`enc`=encodeURIComponent, `|`는 인코딩되어 입력에 못 들어옴 → 충돌 없음, `/` 금지 문제 없음). 서버(admin SDK)만 읽고 쓴다.

| 필드 | 설명 |
|---|---|
| client_id, client_name | `Clients` 문서에서(이름은 스냅샷) |
| item_key | `M:{sku_code 또는 마스터 문서id}` 또는 `F:{자체코드}`. 자체코드는 trim·대문자·1~40자·제어문자 금지 |
| item_id, sku_code | M 키일 때 마스터 값(참고용), F 키는 null |
| item_name | 표시용 스냅샷(1~100자) |
| periods[] | `{version, unit_price, valid_from, valid_to\|null, note?, by, at}` 최근 20개. 날짜 `YYYY-MM-DD` KST 기준, 양끝 포함, `valid_to` null=무기한 |
| rev | 문서가 쓰일 때마다 +1. 기간의 `version`은 그 기간을 마지막으로 쓴 시점의 `rev` |
| company_code, created_at, updated_at, updated_by | 서버가 채움 |

- `unit_price`: **공급가 기준 정수 원, 1 이상 10억 이하.** 소수·0·음수 거부 — 주문 스키마가 정수만 받고(`scm.schema.ts:8`), 서버 비교가 `|| 0`이라 0은 "가격 없음"과 구분되지 않기 때문(`sales.service.ts:113`). 무상은 수동 변경(승인)으로.
- 기간 겹침 불허. 한 문서에 겹치는 기간이 없다는 불변식은 쓰기 트랜잭션에서만 보장.
- 20개 초과 시 가장 오래된 **종료된** 기간부터 잘라낸다(원본은 로그에 있음). 종료 안 된 기간이 20개면 409 `PRICE_PERIODS_LIMIT`.

**`Companies/{cc}/ClientPriceChanges/{auto}`** — 같은 트랜잭션에서 1건씩 추가, 수정·삭제 불가. `{price_id, client_id, item_key, action:'CREATE'|'UPDATE'|'END'|'DELETE'|'AUTO_CLOSE', before, after, source:'MANUAL'|'EXCEL', reason?, by, at}`. 이력 조회는 `price_id` 등호 1개 + 메모리 정렬(최근 200).

**수주 줄 추가 필드**(`SalesOrders.items[]`, 읽기 호환: 없으면 `MASTER` 취급): `price_source` `'PRICE_LIST'|'MASTER'|'MANUAL'`, `list_price`(판정에 쓴 기준 단가), `price_list_version`(기간 version, PRICE_LIST일 때), `price_key`(F 키로 받은 경우).

**규칙**: 변경 없음. `Companies/**` 쓰기 전면 거부(`firestore.rules:5-9`)이고 `ClientPrices`·`ClientPriceChanges`는 읽기 규칙이 없어 클라이언트 접근이 거부된다. 화면은 전부 서버 GET으로 읽는다. 나중에 실시간 구독이 필요하면 `ClientPrices` 읽기 규칙 추가가 필요하며 배포는 사장님 몫.

## 2. 순수 함수 `lib/sales/clientPrice.ts` (서버 두 곳이 공유 → 화면 표시와 서버 계산이 어긋나지 않는다)

`priceDocId(clientId,key)` · `itemPriceKey(master|null, priceKey?)`(마스터 있으면 M, 없고 `price_key`면 F, 둘 다 없으면 null) · `resolvePeriod(periods, today)` · `applyPeriod(periods, next, today, editVersion?)` · `addDays(YYYY-MM-DD, n)`(UTC 날짜 산술, 월말·윤년). 겹침이면 에러 코드 반환.
- 유효 판정: `valid_from ≤ today ≤ (valid_to ?? ∞)`.
- 겹침: 닫힌구간 교차. **자동 종료 예외**: 새 기간이 `valid_to` null이고 뒤에 다른 기간이 없고 기존 열린 기간이 더 일찍 시작하면, 기존을 `새 시작일−1일`로 닫고 로그 `AUTO_CLOSE`. 새 기간이 유한 기간이면 안쪽 삽입으로 꼬리가 사라지므로 자동 종료하지 않고 409.

## 3. 수주 연동 — `SalesService.createOrder` 변경 (코드 수정은 구현 PLAN)

1. 읽기 단계(`sales.service.ts:81-100` 뒤, 쓰기 전)에 줄별 `priceId`를 계산해 `transaction.getAll(...refs)` 1회(중복 제거). 거래처 필수는 S1에서 확정(`client_id` 필수).
2. 줄마다: `master`(기존 맵) → `item_key` → 유효 기간 → `기준단가 = 단가표 ?? master`, `source`.
3. 판정표:

| 요청 `price` | 결과 | 승인 |
|---|---|---|
| 없음 / 기준단가와 같음 / (단가표가 있을 때) 마스터가와 같음 | 기준단가, `PRICE_LIST` 또는 `MASTER` | 불필요 |
| 그 밖의 값 | 요청값, `MANUAL`, `list_price`=기준단가 | master/admin 즉시, 그 외 `PENDING_PRICE_APPROVAL`(기존 `:116-120`) |
| 간이 품목, `price_key` 없음 | 종전 그대로(`:109-111`) | 종전 그대로 |

4. 이후 공급가·VAT·신용 한도·채번은 종전 그대로(단가가 먼저 정해지므로 한도 검사에 반영).
5. 같은 SKU가 창고별로 다른 마스터 price를 가질 때의 비결정성(§0)은 단가표가 없는 품목에 남는다. 이 설계는 고치지 않고 별도 결함으로 분리 보고한다(단가표를 쓰면 해당 품목은 결정적이 된다).
6. 선행 정리(같은 PLAN, 최소 diff): `pipeline/route.ts:23-28` 게이트를 `master/admin 또는 canApproveOrders`로, `canApprovePrice`를 `canApproveOrders` 결과로 전달. 안 하면 부장이 가격 승인을 못 한다.

## 4. API (모두 `verifyUser`, 회사 코드=토큰, 본문의 company/금액 필드 무시)

권한 약어: **V**=master/admin 또는 `canViewSales`, **W**=master/admin 또는 (`canWriteSales` ∧ `canApproveOrders`).

| 메서드 경로 | 권한 | 본문 / 응답 |
|---|---|---|
| GET `/api/sales/price-list?client_id=&cursor=` | V | 거래처의 문서 최대 200건(`client_id` 등호 + 문서ID 순 커서). `{items:[{priceId,item_key,item_name,periods,rev,current}], nextCursor}` |
| POST `/api/sales/price-list/resolve` | V | `{client_id, lines:[{item_id?,price_key?}]≤200}` → `{prices:{[lineIdx]:{unit_price,source,version?,valid_to?}}}` (수주 화면 표시용, §2 함수 공유) |
| POST `/api/sales/price-list` | W | `{client_id,item_id?\|price_key?,item_name?,unit_price,valid_from?,valid_to?,note?,expected_rev,period_version?}` — `period_version` 있으면 그 기간 수정, 없으면 새 기간. 신규 문서는 `expected_rev:0`. 201/200 `{priceId,rev}` |
| DELETE `/api/sales/price-list/{priceId}?period=&expected_rev=` | W | **아직 시작 안 한 기간만** 삭제. 시작된 기간은 종료(수정으로 `valid_to`) |
| GET `/api/sales/price-list/{priceId}/history` | V | 변경 로그 최근 200 |
| POST `/api/sales/price-list/import` | W | FormData `file`, `mode=preview|commit`, `allowFree=true|false`(마스터에 없는 코드를 F 키로 등록할지) |

멱등: 같은 요청 재전송은 `rev` 불일치로 409(화면은 새로고침하면 반영돼 있음), 엑셀 확정은 기간이 동일하면 `unchanged`로 건너뛰어 재실행해도 안전.

## 5. 엑셀

- **양식 열**: 거래처ID(선택) · 거래처명 · 품목코드 · 품목명 · 단가 · 시작일 · 종료일 · 비고. 시작일 비면 오늘(KST).
- 검증기 재사용: 확장자·크기·매직바이트·시트 수(`excelValidation.ts:1-10,39,62`), 파서 `worksheetToJson`(`withRowNumber`). 행 상한은 **2,000**(자체 상수).
- 거래처: ID 우선, 없으면 이름 정확 일치(trim·대소문자 무시). 이름이 둘 이상이면 `CLIENT_AMBIGUOUS`. 품목: `품목코드`를 마스터 `sku_code`/문서id에서 찾고, 없으면 `allowFree`일 때만 F 키. **품목명만으로 매칭 금지.**
- 값: 문자열 단가는 `^\d+$` 또는 천단위 쉼표만, 그 외(`1500원`,`1.5`,`-3`)는 행 오류. 날짜는 `YYYY-MM-DD`/`.`/`/`, 달력상 유효해야 함. 엑셀 날짜 셀은 UTC 날짜부로 읽는다(`exceljsRead.ts:116`, 날짜 셀은 시간대가 없어 KST 자정이 하루 밀리지 않는다 — 경계 테스트 포함).
- 같은 파일에서 같은 (거래처,품목)은 파일 순서대로 한 트랜잭션에 적용하고, 앞 행과 겹치면 뒤 행이 `ROW_DUPLICATE_PERIOD`.
- 미리보기: 행별 `new|update|unchanged|error`, 요약, 자체 품목 N건 경고. 확정: (거래처,품목) 묶음당 트랜잭션 1회(쓰기 2건), 행 단위 부분 성공, 응답 `{applied, unchanged, failed:[{row,code,message}]}`.
- **내보내기**: 클라이언트가 `GET /api/sales/price-list`로 받은 값을 `loadExcelJsEngine`+`downloadWorkbook`으로 쓰고, **모든 문자열 셀을 `safeCell`로 감싼다**(`inviteExcel.ts:101` 방식). 파일명은 `[\\/:*?"<>|]` 제거.

## 6. 오류 코드

| code | HTTP | 발생 |
|---|---|---|
| INVALID_INPUT / INVALID_PRICE / INVALID_PERIOD | 400 | 형식 오류 / 정수·범위 위반 / 날짜 형식·시작>종료 |
| PRICE_LIST_FORBIDDEN | 403 | W 없음(조회는 V 없음이면 403) |
| CLIENT_NOT_FOUND / ITEM_NOT_FOUND / PRICE_NOT_FOUND | 404 | 거래처(다른 회사 포함)·품목·기간 없음 |
| PRICE_PERIOD_OVERLAP / PRICE_REV_CONFLICT / PERIOD_ALREADY_STARTED / PRICE_PERIODS_LIMIT | 409 | §2 / 동시 수정 / 시작된 기간 삭제 / 열린 기간 20개 |
| (엑셀 행) CLIENT_AMBIGUOUS · ROW_DUPLICATE_PERIOD · FREE_ITEM_NOT_ALLOWED | — | 응답 `failed[]` 안에서만 |

## 7. 테스트할 변형 입력 (vitest, **실패 케이스는 `set/update/getAll` 쓰기 0회 단언**)

1. **유효기간**: 경계 포함(오늘=시작일·종료일 통과, 어제/내일 밖), 시작>종료 400, 달력 오류(`2026-02-30`), 윤년 `addDays('2028-02-28',1)`·월말·연말. 2. **겹침**: 부분 겹침·완전 포함·시작일 동일 → 409; 열린 기간 위에 열린 새 기간 → 자동 종료+`AUTO_CLOSE` 로그; 유한 새 기간이 열린 기간 안 → 409; 뒤에 기간이 있는 열린 새 기간 → 409.
3. **같은 품목 중복**: 같은 거래처·SKU 두 번 등록은 한 문서(`getAll`에서 한 번만 읽음), 마스터 `sku_code`가 같은 두 창고 품목은 같은 키, M 키와 같은 문자열의 F 코드는 별개, 엑셀 같은 파일 중복 행.
4. **음수·소수**: 단가 `-1`·`0`·`1.5`·`'1500'`·`NaN`·10억+1 → 400. 엑셀 `1,500`(통과)·`1500원`·`1.5`·수식 셀(결과값만).
5. **다른 회사 id**: 다른 회사 `client_id`/`priceId` → 404(존재 노출 없음), 본문에 `company_code`·`unit_price` 변조 필드를 넣어도 무시, `client_id`에 `/`·`|`·`..` 포함 → 400 또는 안전한 ID.
6. **동시 수정**: 같은 `expected_rev` 두 요청 → 한 쪽 409, `ClientPriceChanges` 1건만 증가. 수주 생성 트랜잭션 중 단가 수정 → 수주가 재시도되어 일관된 한쪽 단가만 사용.
7. **수주 판정**: 표 §3 각 행, 단가표가 마스터보다 낮을 때 마스터가를 보낸 요청이 교정되는지, 단가표 단가+직원 → 승인 없음, 다른 값+직원 → `PENDING_PRICE_APPROVAL`, 간이 품목+`price_key` 적중, 거래처 다름 → 마스터, 기간 밖 → 마스터, 줄 스냅샷 필드 저장.
8. **권한**: V 없음 403, W 부분(`canWriteSales`만) 403, master 통과, 신규 라우트가 서버 게이트 표에서 `/api/sales` 매칭되는지.
9. **엑셀**: 2,000행 초과·확장자·매직바이트 불일치·빈 파일, 500행 중 3행 오류 부분 성공, 재확정 시 전부 `unchanged`, 내보내기 셀 `=cmd`·`@x` 접두 처리, 거래처명 중복 행.
