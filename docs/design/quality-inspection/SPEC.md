# SPEC — 품질 검사

## 0. 현황 (2026-10-03 코드 조사, 읽기 전용) — 경로는 `src/` 기준

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 모듈 구독 | `/api/qms/**` 는 `verifyUser` 가 경로로 판정(`['qms']`). 일부 라우트의 `checkModuleEntitlement` 는 중복 방어 | `lib/api-auth.ts:171-174`, `lib/subscription/apiModuleGate.ts:69` |
| 구독 판정 함정 | `checkModuleEntitlement` 는 `role==='admin'` 이면 구독 여부와 무관하게 허용 → 훅에서는 **role 을 넘기지 않는다** | `lib/moduleEntitlement.ts:19-21` |
| 권한 | 보기 `canViewProduction`, 쓰기 master/admin 또는 `canWriteProduction`. 승인 전용 키 없음. 직급은 `userData.rank`+`RankWeight`(팀장 60) | `lib/qms/qmsPermission.ts:8-37`, `constants/rankWeight.ts:3-14`, `utils/permissions/types.ts:7-13` |
| 검사 POST | 필수 검증은 `lot_size>0` 뿐. `defect_count=Number(..)` 가 `NaN`·음수여도 `> Ac` 가 거짓이라 **PASS** | `inspections/route.ts:98-114,124-127` |
| AQL | `getAqlSampleSize` — 로트 1 은 `max(2,..)` 로 올려 시료 2 > 로트 1. `inspection_level`·`aql_value` 는 검증 없이 문서에 원문 저장 | `lib/qms/aqlSamplingTable.ts:68-90`, `inspections/route.ts:117-121,160-165` |
| 번호 | `INSP-YYYYMM-…` 의 월이 **UTC**(KST 1일 0~9시에 전월) | `inspections/route.ts:139` |
| 기록 필드 | `defect_count`·`sample_size`·AQL 수치뿐, 측정값·기준서 없음. `status` 는 `COMPLETED`/`NCR_TRIGGERED` | `inspections/route.ts:138-157` |
| 목록 | 최근 100건(`orderBy created_at`) — 오래된 대기 건이 안 보인다 | `inspections/route.ts:59-63` |
| WORM 정정 | `corrections` 하위 컬렉션, 임의 필드 허용, 원본 불변 | `inspections/route.ts:180-243` |
| 보류 | LOT 필드 `quantity`(없으면 `current_qty`)·`hold_qty`·`quality_status:'HELD'/'RELEASED'`, 보류번호 `generateDocNumber('HOLD',tx)` | `lots/holds/route.ts:58-59,63-97,109-140` |
| 보류 목록 | `hold_qty>0` LOT 의 `holds` 하위, `lot_number`·`item_name` 읽음 | `lots/holds/listHeldLots.ts:20-48` |
| LOT 시드 | `InventoryLots/LOT-xxxxxx` `{lot_number, sku_code, item_name, quantity, hold_qty:0, quality_status:'RELEASED'}` | `app/api/companies/seed-demo/route.ts:91-100` |
| lotTracker | 클라이언트 SDK, 필드 `qty`·`item_code`·`ON_HOLD`·`is_allocated`. **호출 0건**(grep), 클라이언트 쓰기는 규칙이 거부 | `lib/scm/lotTracker.ts:1-14,29,54`, `firestore.rules:5-9` |
| 입고 검수 | 트랜잭션: 읽기(창고·발주·품목·재고) → 쓰기(`InboundOrders`·재고+·`Returns`). 문서 id 는 `inboundRef` 자동 | `shipments.ts:32-123` |
| 입고 모듈 게이트 | `INBOUND_CHECK` 은 sales/scm 만 → 품질 단독사 호출 불가. 권한 `canManageWarehouse` | `apiModuleGate.ts:85`, `app/api/scm/route.ts:57-66` |
| 파일 크기 | `shipments.ts` 198줄(200줄 래칫), `QmsDashboardView.tsx` 472줄 | `wc -l` |
| 상태머신 | `QMS_INSPECTION` 정의만 있고 호출처 0, 현행 `COMPLETED`·`NCR_TRIGGERED` 가 맵에 없음 | `assertTransition.ts:28-35` |
| CoA | `test_items` 배열 필수(빈 배열 통과), 판정 PASS 만 발행, 정정의 최신 `judgment` 우선 | `coa/route.ts:37-43,55-81,99` |
| 통계 | 공급사 통계는 `judgment!=='PASS'` 전부 불합격, 카드는 `judgment==='PASS'` 집계 | `supplierQualityEngine.ts:64-68`, `QmsStatsCards.tsx:17` |
| 유형 코드 | `INCOMING`·`IN_PROCESS`·`FINAL_OUTGOING` (사용자 초안의 INBOUND·PROCESS·FINAL 아님) | `modals/QmsInspectionModal.tsx:58-60`, `supplierQualityEngine.ts:52` |
| 규칙 | `qms_inspection_results`·`qms_coas` 읽기 규칙 있음, `qms_specs` 규칙 없음 = 클라이언트 읽기 거부 | `firestore.rules:837-856` |
| 채번 | `generateDocNumber` 는 트랜잭션 안에서 get 뒤 즉시 set → 한 트랜잭션에 두 번 부르면 두 번째 get 이 쓰기 뒤라 거부 | `lib/counters/docCounters.ts:36-60` |

## 1. 데이터 모델

**`Companies/{cc}/qms_specs/{specId}`** (자동 id, 서버만 읽고 씀. 기준서 항목은 불변 — 수정=새 버전)

| 필드 | 설명 |
|---|---|
| item_key / match_keys / item_name | `sku_code`(없으면 `item_id`) / `[sku_code, item_id]` 중 있는 것(입고 `item_id` 는 문서 id 일 수도 SKU 일 수도 있어 `shipments.ts:67-80` 처럼 둘 다 매칭) / 표시명 |
| inspection_type | `INCOMING`·`IN_PROCESS`·`FINAL_OUTGOING` |
| version, active, supersedes, superseded_by | 정수 1~, 한 (item_key, type) 당 `active:true` 는 1개 |
| aql_level, aql_value | `I`·`II`·`III`(기본 II) / `1.0`·`2.5`·`4.0`(기본 2.5) |
| items[1..30] | `{item_no(1..n 순번), name(1~40), method(0~60), unit(0~10), type:'NUMERIC'\|'PASS_FAIL', lower?, upper?, target?, critical:boolean}`. NUMERIC 은 lower·upper 중 하나 이상 필수, `lower<=upper`, 유한한 수. PASS_FAIL 은 한계값 금지. `name` 중복 불가 |
| change_note | v2 이상은 필수(1~200자) |
| created_by(_name), created_at, deactivated_by, deactivated_at | uid·이름·ISO 시각 |

**검사 문서 `qms_inspection_results/{id}` 추가 필드**(기존 필드·`inspection_type` 코드 유지): `status` += `PENDING_INSPECTION`·`CONDITIONAL_PASS`·`CANCELLED`, `spec_id`, `spec_version`, `spec_snapshot{aql_level,aql_value,items[]}`(그때 기준 보존), `samples[]`(행 = 시료, `{ "1":12.3, "2":"OK" }` 키는 `item_no`), `item_summary[{item_no,name,unit,lower,upper,n,ng,min,max,mean,judgment}]`, `defect_count`(= 불량 시료 수, 서버 계산), `effective_judgment`(없으면 `judgment`), `concession{reason,approved_by,approved_by_name,approved_at,self_approved}`, `lot_id`, `source_inbound_id`, `source_po_id`, `previous_inspection_id`, `warehouse_id`. 대기 문서는 `judgment:null`, 측정 필드 없음. **결과 필드는 한 번만 쓴다**(대기→결과 1회, 이후 정정은 `corrections`). 가변은 `status`·`effective_judgment`·`concession` 뿐이고 특채 API 만 바꾼다.

**LOT `InventoryLots/{lotId}`** — 데모 시드·보류 API 스키마를 정본으로: `lot_number, sku_code, item_name, quantity, hold_qty, quality_status('PENDING_INSPECTION'\|'RELEASED'\|'HELD'), source('INBOUND'\|'MANUAL'\|'DEMO'), inbound_id, po_id, warehouse_id, supplier_id, concession, concession_inspection_id, created_by, created_at, updated_at`. 옛 필드 대응: `qty→quantity`, `item_code→sku_code`, `ON_HOLD→HELD`, `AVAILABLE→RELEASED`; `REJECTED`·`EXPIRING_SOON`·`is_allocated` 는 쓰는 곳이 없어 버린다. 문서 id: 입고 `LOT_{inboundId}_{idx}`(결정적, 재실행 중복 불가), 수동 `LOT_{lot_number}`(`lot_number` 는 `^[A-Za-z0-9._-]{1,40}$`). 보류 문서(`holds/{id}`)에 `inspection_id`·`source:'INSPECTION'` 추가.

## 2. 판정 알고리즘 (순수 함수 `lib/qms/judgeBySpec.ts` — 서버·화면 미리보기 공용)

1. 입력 검증: `lot_size` 1 이상 **정수**. 시료 수 `recommended = lot_size===1 ? 1 : getAqlSampleSize(...).sampleSize`(로트 1 보정). `recommended>500` → 400 `SAMPLE_TOO_LARGE`. `samples.length !== recommended` → 400 `SAMPLE_SIZE_MISMATCH{expected}`.
2. 셀: NUMERIC 은 JSON **number**(유한)만, 문자열 `"1.5"`·null·누락은 400 `INVALID_MEASUREMENT{row,item_no}`. PASS_FAIL 은 `'OK'`/`'NG'`. 모르는 `item_no` 키도 400.
3. NUMERIC 합격 = `lower<=v<=upper`(**경계 포함**, 반올림·오차 보정 없음 — 입력값 그대로 비교, `10.499` 는 통과, `10.5000001` 은 상한 10.5 에서 NG).
4. 불량 시료 = 한 항목이라도 NG 인 행. `defect_count` = 그 수. 항목 판정 = NG 0건이면 PASS(표시용).
5. 전체: `critical` 항목에 NG 가 하나라도 있으면 FAIL(AQL 무시). 아니면 `defect_count>Ac` → FAIL, 아니면 PASS. 상태 `FAIL→NCR_TRIGGERED`, `PASS→COMPLETED`(기존 값 유지).
6. 기준서 없는 검사(레거시)는 지금 동작 유지하되 **고친다**: `defect_count` 는 0 이상 정수이고 `sample_size` 이하(아니면 400 `INVALID_INPUT`, NaN→PASS 차단), `inspection_level`∈{I,II,III}, `aql_value`∈{1,2.5,4}, 번호의 월은 KST. 응답·필드 모양은 그대로.

## 3. API (모두 `verifyUser` → 회사 코드는 `userData` 에서만, 본문의 회사·판정·불량 수·검사원명은 읽지 않는다)

| API | 권한 | 동작 |
|---|---|---|
| `GET /api/qms/specs?specId=&item_key=&inspection_type=&active=` | 보기 | 단건·목록(최대 500, `match_keys array-contains`/`item_key` 동등 → 나머지 메모리 필터) |
| `POST /api/qms/specs` | 쓰기 | 본문 `{item_key,item_name,inspection_type,aql_level?,aql_value?,items[],change_note?, supersedes?}`. 트랜잭션에서 `item_key` 동등 쿼리를 읽어(`tx.get(query)`) 활성본 확인. 활성본 있는데 `supersedes` 없음 → 409 `SPEC_ALREADY_EXISTS`, `supersedes` 가 현재 활성본 아님 → 409 `SPEC_SUPERSEDED`. 있으면 옛 버전 `active:false,superseded_by` 갱신 + 새 `version+1` 생성. 201 `{specId,version}` |
| `PATCH /api/qms/specs` | 쓰기 | `{specId,active:false}` 비활성화만(되살리기는 새 버전). 이미 비활성 → 200 멱등 |
| `POST /api/qms/inspections` | 쓰기 | 기존 + `spec_id`·`samples`(→즉시 판정), 또는 `pending:true`(대기 등록, 측정 없음), `lot.lot_number`, `previous_inspection_id`. 헤더 `Idempotency-Key`(선택, 있으면 문서 id `INSP_{key}`, 재요청 200 `idempotent`) |
| `POST /api/qms/inspections/[id]/execute` | 쓰기 | 대기 건 측정 `{spec_id,samples,notes?}` |
| `POST /api/qms/inspections/[id]/concession` | 승인자 | `{reason(10~300자)}` |
| `GET /api/qms/inspections?status=&lot_id=` | 보기 | `status` 지정 시 `where status==` 만(최대 200, 메모리 정렬) — 기존 최근 100건 목록은 그대로 |
| `GET /api/qms/lots?lot_number=&quality_status=` | 보기 | LOT 목록(최대 200). 보류 모달의 LOT 선택기용 |
| `POST /api/qms/coa` | 쓰기 | `test_items` 를 **서버가 채움**(§6) |

**검사 실행 트랜잭션(execute·spec 모드 POST 공통)** — 읽기 전부 → 쓰기. 읽기: 검사 문서 → 기준서(`spec_id`) → LOT(`lot_id` 또는 `lot_number`+SKU 쿼리) → (FAIL 이면) 보류번호 채번(마지막 읽기, 1회). 쓰기: 검사 문서 → LOT 효과 → 보류 문서.
- 검증 순서(쓰기 0): 검사 문서 없음 404 / `PENDING_INSPECTION` 아님 409 `ALREADY_INSPECTED` / 기준서 없음(다른 회사 id 포함) 404 `SPEC_NOT_FOUND` / `active:false` 이고 `superseded_by` 있음 409 `SPEC_SUPERSEDED{active_spec_id}`, 없음 409 `SPEC_INACTIVE` / 품목 불일치 400 `SPEC_ITEM_MISMATCH` / 유형 불일치 400 `SPEC_TYPE_MISMATCH` / §2 검증.
- 검사 번호: `INSP-{KST YYYYMM}-{docId 앞 5자}`(카운터 안 씀 → 한 트랜잭션 채번 1회 제약과 충돌 없음). 보류번호만 `generateDocNumber(tx)` 를 마지막에 1회.
- **LOT 효과**: 없으면(수동 등록) `MANUAL` LOT 생성(`quantity=lot_size`, `PENDING_INSPECTION`). 있는데 `lot_size>LOT.quantity` → 409 `LOT_SIZE_EXCEEDS_LOT`, SKU 다름 → 409 `LOT_ITEM_MISMATCH`. PASS → `quality_status` 가 `PENDING_INSPECTION` 일 때만 `RELEASED`(이미 `HELD` 면 유지). FAIL → 보류 생성 `hold_qty = quantity − 기존 hold_qty`(0 이하면 보류 생략), `quality_status:'HELD'`. 보류 로직은 `lib/qms/lotHold.ts` 로 뽑아 보류 API 와 공유(동작 동일, 기존 `qms-holds*.test.ts` 가 보증).
- 재검사: `previous_inspection_id` 는 같은 회사·같은 LOT 일 때만(아니면 400). 새 문서로 쌓고 이전 문서는 불변. 재검사 합격이 이전 보류를 **자동 해제하지 않는다**(보류 해제 API 또는 특채로만).

**특채 트랜잭션**: 읽기(검사 → LOT → 보류 쿼리 `inspection_id==`) → 쓰기. 조건: `judgment==='FAIL'`·`status==='NCR_TRIGGERED'` 아니면 409 `NOT_CONCESSIBLE`, 이미 `CONDITIONAL_PASS` 면 409 `ALREADY_CONCEDED`(동시 2건 중 하나만 성공). 승인자 = master/admin 또는 (`rank` 가중치 ≥ 60 **이고** 쓰기 권한), 아니면 403 `CONCESSION_APPROVER_REQUIRED`. 검사자 본인 승인 → 409 `SELF_APPROVAL_FORBIDDEN`, 단 master/admin 은 허용하되 `self_approved:true` 기록. 쓰기: 검사 `status`·`effective_judgment:'CONDITIONAL_PASS'`·`concession`, 해당 보류들 `RELEASED(release_reason:'CONCESSION')`, LOT `hold_qty` 감소·0 이면 `RELEASED`, `concession:true`. 재고 수량은 건드리지 않는다("합격처럼 다루되 표시").

## 4. 입고 검수 훅 (`lib/qms/inboundQuality.ts`, `shipments.ts` 에는 호출만)

1. **트랜잭션 전** `planQmsInbound(adminDb, cc, rawItems)`: `checkModuleEntitlement(cc,'qms')`(role 생략). 미구독 → `null` 반환, 이후 코드는 0줄 실행(= 현행). 읽기 오류 → 입고를 막지 않고 `qms_skipped_reason:'ENTITLEMENT_READ_FAILED'` 를 입고 문서·응답에 남긴다(`shipments.ts:96-100` 의 `journal_skipped_reason` 선례). 구독이면 `good_qty>0` 품목마다 `qms_specs` 에서 `match_keys array-contains item_id` + `INCOMING`·`active` 를 메모리 필터로 찾는다.
2. **트랜잭션 쓰기 단계** `writeQmsInbound(tx, …)`: 품목마다 LOT(`source:'INBOUND'`, `quantity=good_qty`, `lot_number=LOT-{KST YYYYMMDD}-{inboundId 앞5자}-{idx+1}`; 기준서 있으면 `PENDING_INSPECTION`, 없으면 `RELEASED`). 기준서 있으면 대기 검사 문서 `INSP_INB_{inboundId}_{idx}`(`lot_size=good_qty`, `lot.supplier_id` 포함 → 공급사 통계 연결). 읽기 단계 추가 없음(쓰기만) → 읽기→쓰기 순서 보존. 응답에 `qms_pending: n` 추가.
3. `shipments.ts` 는 198줄이라 호출 3줄을 더하면 201줄 → 기존 줄 1개를 병합해 200줄 이하로 맞춘다(PLAN 검증 항목).
4. 불량 수량(`defect_qty`)·`Returns`·재고 증가는 그대로. 불합격이 되어도 재고는 되돌리지 않는다.

## 5. 집계·표시 변경

- `supplierQualityEngine.ts:64-68`: `PENDING_INSPECTION`·`CANCELLED` 는 건너뜀. `QmsStatsCards.tsx:17` 도 같은 필터, "검사 대기 N" 카드 추가.
- `assertTransition.ts` 맵에 현행 값 추가: `PENDING_INSPECTION→COMPLETED|NCR_TRIGGERED|CANCELLED`, `NCR_TRIGGERED→CONDITIONAL_PASS`. 검사 라우트가 전이마다 `assertTransition('QMS_INSPECTION',…)` 호출.
- `lotTracker.ts` 삭제(PLAN 시작 때 호출 0건 재확인). 서버판은 `lib/qms/lotService.ts`(`inboundLotDraft`·`manualLotId`).

## 6. 성적서(CoA) 시험 항목

검사 문서에 `item_summary` 가 있으면 `test_items` 를 서버가 `[{name, method, unit, spec:'lower~upper'|'합/부', result:'min~max'|'전수 OK', judgment}]` 로 채우고 본문 값은 무시(`test_items_source:'MEASURED'`). 없으면(레거시) 현행대로 본문 배열(`'CLIENT'`). 발행 가능 판정은 최종 = 정정 최신 `judgment` > `effective_judgment` > `judgment` 이고, `PASS` 또는 `CONDITIONAL_PASS` 허용(후자는 `final_judgment:'CONDITIONAL_PASS'`·`concession_reason` 기재).

## 7. 오류 코드

| code | HTTP | 발생 |
|---|---|---|
| INVALID_INPUT / INVALID_MEASUREMENT / SAMPLE_SIZE_MISMATCH / SAMPLE_TOO_LARGE / SPEC_ITEM_MISMATCH / SPEC_TYPE_MISMATCH / INVALID_SPEC | 400 | 입력·측정·시료 수·기준서 검증 |
| 403 / CONCESSION_APPROVER_REQUIRED / MODULE_NOT_SUBSCRIBED | 403 | 품질 권한 없음 / 승인자 아님 / 품질 미구독 |
| 404 SPEC_NOT_FOUND / 검사 없음 / LOT 없음 | 404 | 다른 회사 id 포함(경로가 회사 하위라 존재 노출 없음) |
| SPEC_ALREADY_EXISTS / SPEC_SUPERSEDED / SPEC_INACTIVE / ALREADY_INSPECTED / LOT_SIZE_EXCEEDS_LOT / LOT_ITEM_MISMATCH / NOT_CONCESSIBLE / ALREADY_CONCEDED / SELF_APPROVAL_FORBIDDEN | 409 | §3 |

## 8. 테스트할 변형 입력 (vitest, **실패 케이스는 모든 `set/update` 0회 단언**, 판정은 `judgeBySpec` 순수 함수를 esbuild 로 실제 실행)

1. 경계: 상한 10.5 에 10.5(PASS)·10.51(NG)·하한 9.5 에 9.5(PASS)·9.49(NG), 하한만/상한만 있는 항목. 2. 소수 `10.499`·정수형 `10`·`-0.5`(음수 하한)·`1e-7`·문자열 `"10"`·`null`·누락 → 규칙대로.
3. 기준 없음: `spec_id` 없이 POST(레거시 모양 유지), `defect_count` `"abc"`·`-1`·`1.5`·`sample_size+1` → 400(NaN→PASS 회귀 방지). 4. 항목 0개·31개·`lower>upper`·PASS_FAIL 에 한계값·이름 중복 → 400.
5. 시료 수: 권장 −1·+1 → 400, `lot_size` 1(시료 1)·1.5·0·`"abc"`·15만 초과(SAMPLE_TOO_LARGE).
6. 버전: v2 등록 후 v1 `spec_id` 로 execute → 409 `SPEC_SUPERSEDED`, 쓰기 0. `supersedes` 없이 같은 품목·유형 재등록 → 409. 동시 2건이 같은 활성본을 `supersedes` → 하나만 성공.
7. 동시 검사: 같은 대기 건에 execute 2건 → 하나만 성공, 둘째 409 `ALREADY_INSPECTED`, LOT·보류 문서 1회분만.
8. 다른 회사 `spec_id`·검사 id·LOT id → 404(존재 노출 없음). 9. 권한: 토큰 없음 401, 보기만 있는 사용자 쓰기 403, 품질 미구독 403, 일반 쓰기 사용자의 특채 403, 본인 승인 409(master 는 `self_approved`).
10. 입고 훅: 미구독 → LOT·검사 `set` 0회·응답 `qms_pending` 키 없음. **role=admin 인데 미구독** → 여전히 0회. 구독+기준서 없음 → LOT `RELEASED` 만. 구독+기준서 → LOT+대기 1쌍. 구독 확인 읽기 오류 → 입고 성공+`qms_skipped_reason`.
11. FAIL → 보류 생성·`HELD`, 이미 전량 보류 LOT 은 보류 생략, PASS → `RELEASED`, 이미 `HELD` 인 LOT 은 PASS 여도 `HELD` 유지. 특채 → 보류 해제·`concession:true`, 이미 특채 409, PASS 건 특채 409.
12. 본문에 `judgment:'PASS'`·`defect_count:0`·`company_code`·`inspector_name`·`test_items` 를 넣어도 무시. 13. CoA: 측정 기반 검사는 클라이언트 `test_items` 무시, 레거시는 현행, 특채 건 발행 표기.
14. 멱등: 같은 `Idempotency-Key` 재요청 → 문서 1개·200 `idempotent`. 15. KST 1일 00:30 검사 번호 월이 당월(UTC 로는 전월).
