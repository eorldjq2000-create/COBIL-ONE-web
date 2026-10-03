# SPEC — 매입 거래처 원장 · 반제 · 통장 대사

## 0. 현황 (2026-10-03 코드 조사, 읽기 전용) — 경로는 `src/` 기준

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 매출 원장 | `clientReceivables`: `SALE_{id}` 양수, `COL_{id}` 음수, 금액 0 이하 생략. 날짜는 `occurred_at` | `services/sales/clientLedger.ts:6-37` |
| 매출 집계 | `SALE`·`COLLECTION` 만 통과·거래처 `client_id`(없으면 이름)로 그룹, 지점 필터 | `app/api/sales/receivables/route.ts:57-73,92-108` |
| 수금 API | `Collections` 문서 + 원장 + 전표(구독사). `client_id` 선택 입력. **`receivable_id` 가 있으면 원장 COLLECTION 을 만들지 않는다** | `app/api/trade/collections/route.ts:28,66-70,138` |
| 연령분석 | 원장이 아니라 `SalesOrders`+`Collections`, 거래처 *이름* 합산 후 FIFO. AR 전용 | `app/api/finance/aging/route.ts:29-37`, `lib/finance/arAging.ts:69-74,92-106` |
| 구매 입고 | `INBOUND_CHECK` 한 트랜잭션: 발주·창고 읽기 → 전표(146/251, 단가 없으면 건너뜀) → `InboundOrders` → 재고 → 발주 상태. **회계 구독 검사 없이** 전표 생성, 잠금은 전표 있을 때만 | `services/scm/scm-actions/shipments.ts:28,78-98,81` |
| 입고 전표 | 차 146 / 대 251, `supplier_id`·`inbound_id`·`source_doc_id`=발주 | `purchaseJournal.ts:71-103` |
| 발주 지급 | `MARK_PO_PAID`(권한 `canWriteFinance`): **발주 전액 토글**, 구독사만 전표(차 251/대 103, 금액 `PO.total_amount`) | `purchaseOrderActions.ts:61-135`, `app/api/scm/route.ts:70` |
| 지급 취소 | `paid:false` 는 상태만 되돌리고 **전표를 되돌리지 않는다**. 발주에 전표 id 도 안 남김 | `purchaseOrderActions.ts:128-135` |
| 공급사 반품 | 입고 후 반품(`handleCreatePostReceiptReturn`): 전표(차 251/대 146)+잠금+상한(`checkReturnJournalCap`). 검수 불량 반품은 전표 없음(`DEFECT_NOT_BOOKED`) | `quality.ts:76-158,64`, `qualityHelpers.ts:16-47,49` |
| 거래처 | 발주 `supplier_id`=`vendor_id`=`Clients` 문서 id, 이름 `supplier_name`. 선택 목록 100개 상한 | `purchase.service.ts:98-101`, `hooks/usePurchaseOrders.ts:65,96` |
| 매입 세금계산서 | `PURCHASE_VAT` 전표(차 135/대 251), 거래처는 이름 문자열만 | `app/api/finance/tax/route.ts:66-85` |
| 경비 전표 | 차 비용(8xx)/대 **253** (103 아님) | `services/budget/expenseJournal.ts:41-60` |
| 전표 스키마 | `.strip()`, `bank_tx_id`·`inbound_id` 같은 키 없음. 호출부가 파싱 결과를 버려 추가 필드가 저장됨 | `validators/journalEntry.schema.ts:17-56`, `purchaseJournal.ts:98-102` |
| 전표 빌더 날짜 | 수금·매출 전표 `date` 가 항상 `toKstDateString()` — 은행 거래일 지정 불가 | `clientLedger.ts:55,80` |
| 역분개 | `buildReversalEntry` 는 상태 검사 없음, 라우트만 POSTED/APPROVED 검사 | `lib/finance/reversal.ts:49-63`, `app/api/finance/journal/reverse/route.ts:74` |
| 통장 업로드 | 행 해시 = `계좌_일시_금액_적요`(순번 없음). 행 id = 해시. 계좌 지정 경로는 기존 id 건너뜀, 미지정 경로는 merge set | `lib/excelParser.ts:36-54`, `bankProcessor.ts:36-49,76-79,107-131` |
| 업로드 결함 | ① 라우트가 `account_id` 를 처리 함수에 안 넘겨 **항상 미지정 경로** ② 날짜 셀이 `Date` 객체로 오면 `date.replace` 에서 TypeError ③ 적요에 `/` 가 있으면 문서 id 불가(미실행 추정) ④ 실패한 파일도 `Idempotent_Hashes` 가 남아 재업로드 409 ⑤ 화면은 항상 `accounts[0]` | `app/api/finance/fallback/route.ts:68-75,103`, `lib/excel/exceljsRead.ts:24-27`, `BankContent.tsx:112` |
| 거래 type | `DEPOSIT` / `WITHDRAWAL` (사용자 초안의 `WITHDRAW` 아님) | `excelParser.ts:6,50` |
| 통장 화면 | 계좌 카드·업로드만, 거래 목록 없음. 가짜 업로드 시뮬 버튼 존재 | `BankContent.tsx:66,97-105,160-174` |
| 모듈 게이트 | `/api/finance` = finance, `/api/sales`·`/api/trade` = sales\|scm | `lib/subscription/apiModuleGate.ts:47-48,60` |
| 월 마감 | `assertMonthOpen(db, cc, 'YYYY-MM-DD', tx)`, 잠김 409 `ACCOUNTING_MONTH_LOCKED`, fail-closed | `lib/finance/monthLock.ts:66-95` |
| 규칙 | `Companies/**` 쓰기 거부. `BankTransactions` 읽기는 `canViewFinance` 규칙 있음. 신규 컬렉션 규칙 없음 | `firestore.rules:5-9,721-724,731-733` |

## 1. 데이터 모델

**`Companies/{cc}/supplierPayables/{id}`** (서버 전용, 부호: 발생 `+` 지급·반품 `−`)

| id | type | 만드는 곳 | amount |
|---|---|---|---|
| `PUR_{inboundId}` | PURCHASE | 입고 트랜잭션, 전표를 만든 때만(`'lines' in pjPrep && total>0`) | `+pjPrep.total` |
| `PAY_{poId}_{n}` | PAYMENT | `MARK_PO_PAID paid:true`, `total>0`. `n` = 발주의 `payment_seq`+1 | `−Math.round(total)` |
| `PAYREV_{poId}_{n}` | PAYMENT | `paid:false`(지급 취소) 역방향 | `+` (원 지급 부호 반대) |
| `RET_{returnId}` | RETURN | 입고 후 반품, 전표를 만든 때만 | `−amount` |
| `BPAY_{txKey}` | PAYMENT | 은행 지급 템플릿 | `−tx.amount` |
| `MAN_{key}` · `OPN_{key}` | PURCHASE/PAYMENT | 수기 등록 / 기초잔액(`ref_type:'OPENING'`, 전표 없음) | 부호 규칙 동일 |

공통 필드: `supplier_id`(null 가능=거래처 미지정, 반제 불가), `supplier_name`, `account_code`('251' 기본, 수기·은행 지급만 '253' 허용), `ref_type`(`INBOUND`·`PO_PAYMENT`·`PO_PAYMENT_REVERSAL`·`POST_RECEIPT_RETURN`·`BANK_PAYMENT`·`MANUAL`·`OPENING`), `ref_id`, `po_id`, `inbound_id`, `journal_id`, `bank_tx_id`, `branch_id`, `occurred_at`(KST), `allocated_amount`(절댓값 합, 기본 0), `created_by/created_at`.

**`clientReceivables`(기존)**: 새 문서는 `allocated_amount` 필드만 추가(기존 집계는 모르는 필드 무시 → 안 깨짐). 수기 매출·기초잔액은 `type:'SALE'`+`ref_type:'MANUAL'|'OPENING'`, 수기 수금은 `type:'COLLECTION'` — **기존 집계(`receivables/route.ts:57`)가 그대로 포함**하도록 새 type 을 만들지 않는다. `RETURN`(R1)은 대변 항목.

**`Companies/{cc}/LedgerAllocations/{AL_{key}_{i}}`**: `side`('AR'|'AP'), `client_id`, `debit_ref`(SALE/PURCHASE 문서 id), `credit_ref`(COLLECTION/PAYMENT/RETURN 문서 id), `amount`(양의 정수), `status`('ACTIVE'|'VOID'), `batch_key`, `created_by/created_at`, `void_by/void_at/void_reason`.

**`BankTransactions`(기존) 추가 필드**: `date_ymd`(정규화 날짜, 업로드 때 저장·기존 문서는 읽을 때 계산), `journal_id`, `matched_at`, `matched_by`, `match_kind`('LINKED'|'CREATED'), `date_diff_days`. **`Companies/{cc}/BankJournalLinks/{journalId}`**: `{bank_tx_id, matched_at}` — 전표 하나를 두 거래가 못 가지게 하는 잠금 문서.

**불변식(테스트로 고정)**: ① 잔액 = Σ amount (반제 전후 불변) ② 원장 문서 `allocated_amount` = Σ(ACTIVE 반제 중 그 문서 참조) ③ `0 ≤ allocated_amount ≤ |amount|` ④ 거래 `journal_id` ↔ 링크 문서 1:1.

## 2. 기존 경로 변경 (모두 같은 트랜잭션, 새 읽기 없음 → 읽기 뒤 쓰기 순서 위반 없음)

1. **입고** `shipments.ts:87-93`: 전표를 쓰는 분기에서 `PUR_{inboundRef.id}` 추가(`po_id`·`inbound_id`·`journal_id`·`supplier_id=poData.supplier_id||vendor_id`·`supplier_name`·`branch_id=poData.branch_id`). 단가 없어 전표를 건너뛴 입고는 원장도 없음 → 채무 탭 배너로 노출(`InboundOrders.journal_skipped_reason`).
2. **지급** `purchaseOrderActions.ts:105-127`: 구독 여부와 무관하게 `total>0` 이면 `PAY_{poId}_{n}` 기록, 발주에 `payment_seq`·`payment_ledger_id`·`payment_journal_id` 저장. 잠금(`:98-103`)은 지금처럼 구독사만.
3. **지급 취소** `:128-135`: 발주에 `payment_ledger_id` 가 있으면 ① 그 지급 문서 `allocated_amount>0` 이면 409 `PAYMENT_ALLOCATED`(반제 먼저 해제) ② `PAYREV_…` 기록 ③ 전표가 있으면 `buildReversalEntry` 로 반대 전표 추가(상태는 `resolveEntryStatus`). 없는 레거시 발주는 지금처럼 상태만. 구독사는 `assertMonthOpen`.
4. **반품** `quality.ts:154-163`: `recordReturnJournal` 을 부르는 같은 조건에서 `RET_{returnRef.id}`.
5. **전표 빌더**: `buildCollectionJournal`·`buildSalesJournal` 에 선택 인자 `date` 추가(기본 오늘 — 기존 호출 불변), 신규 `buildSupplierPaymentJournal`·`buildExpenseFromBankJournal`.
6. **업로드**: `fallback/route.ts:103` 이 `account_id` 전달, `bankProcessor` 가 `date_ymd` 저장·`Date`/`2026.08.04`/`20260804`/`2026-08-04 15:30` 정규화, 행 id 의 `/` 치환, 같은 키 충돌 시 접미 `#2`(순번)로 **같은 날 같은 금액·적요 거래를 합치지 않음**(기존 해시와 호환: 첫 건은 기존 id 그대로). 실패한 파일의 해시 문서는 재시도를 막지 않도록 `FAILED` 면 덮어쓰기 허용.

## 3. API (모두 `/api/finance/*`, 인증 `verifyUser`, 회사 = 토큰, 본문의 회사·금액 필드는 읽지 않음)

| 메서드·경로 | 권한 | 핵심 규칙 |
|---|---|---|
| GET `/ledger?side=AR\|AP` | canViewFinance | 거래처별 `{client_id,name,balance,openAmount,unappliedCredit,lastActivityAt}`. 지점 필터 없음(재무 권한자는 전사 열람) |
| GET `/ledger?side&client_id` | 〃 | 원장 행(최근 200) + 행별 `remaining=|amount|−allocated`, 누적 잔액 |
| GET `/ledger/suggest?side&client_id` | 〃 | FIFO 제안 §4 |
| GET `/ledger/aging?side` | 〃 | 미결 항목별 발생일 경과 구간 §6 |
| POST `/ledger/manual` | canWriteFinance + `Idempotency-Key` | `{side,kind:SALE\|COLLECTION\|PURCHASE\|PAYMENT\|OPENING_*, client_id, amount, date, memo, account_code?, supply/vat?}` 전표 생성(구독 `with_journal`, OPENING 은 전표 없음), `assertMonthOpen(date)` |
| POST `/ledger/allocations` | canWriteFinance + `Idempotency-Key` | `{pairs:[{debit_ref,credit_ref,amount}] ≤50}` 원자적 §4 |
| POST `/ledger/allocations/{id}/void` | 〃 | `{reason}` 상태 VOID + 두 문서 `allocated_amount −=` |
| GET `/bank/transactions` | canViewFinance | `account_id,status(UNMATCHED\|MATCHED\|ALL),from,to,cursor` 100건, `created_at desc`+문서 id |
| GET `/bank/transactions/{id}/candidates` | 〃 | §5 후보 |
| POST `/bank/transactions/{id}/match` | canWriteFinance | `{journalId}` 상태 기반 멱등 |
| POST `/bank/transactions/{id}/unmatch` | 〃 | `{reason}` |
| POST `/bank/transactions/{id}/journal` | 〃 | `{template,client_id?,counter_account?,memo,date?}` §5 |

멱등: `Idempotency-Key`(영숫자·하이픈 8~64자, `aging/journal/route.ts:40-45` 와 동일) — 반제 `AL_{key}_0` 존재 시 본문이 같으면 200 `{idempotent:true}`, 다르면 409. 대사 API 는 거래 문서 상태가 멱등 기록(같은 전표로 재요청=200, 다른 전표=409 `ALREADY_MATCHED`).

## 4. 반제 알고리즘

- 항목: 차 항목 = SALE/PURCHASE(`amount>0`), 대 항목 = COLLECTION/PAYMENT/RETURN(`amount<0`). `remaining = |amount| − allocated_amount`.
- 확정 검증(트랜잭션 안, 문서 2개×쌍 읽기): 존재·같은 `client_id`(null 불가)·같은 side·부호·`amount ≤ min(차 remaining, 대 remaining)`(같은 요청 안 쌍들의 누적 포함) → 쓰기: 반제 문서 + 두 원장 `allocated_amount += amount`. **잔액·금액·전표는 안 건드림.**
- 제안(읽기 전용, 저장 안 함): 우선순위 ① AP 는 같은 `po_id` ② 금액이 정확히 같은 단건(오래된 순) ③ FIFO(`occurred_at`, 문서 id). 한 대 항목이 여러 차 항목을 나눠 덮고 한 차 항목이 부분 반제로 남을 수 있음(부분 지급). 남는 대 항목 = 선급·과지급(`unappliedCredit`)으로 표시, 강제 반제 없음.
- 해제: VOID 후 같은 항목을 다시 반제 가능(새 문서). **월 마감 영향 없음**(전표·금액 불변) — 대신 `LedgerAllocations` 에 사유·시각 영구 보존.

## 5. 통장 대사

**후보**: 거래 `date_ymd` ±`MATCH_DATE_WINDOW_DAYS`(3) 의 `JournalEntries`(`date` 범위, 최대 500) 중 ① `status≠REJECTED`·`reversed_by` 없음 ② 103 줄 순액(차−대)이 `DEPOSIT=+amount`, `WITHDRAWAL=−amount` ③ `BankJournalLinks` 없음. 정렬: 날짜 차 → 금액 정확 → 생성순. 후보 1개면 `suggested:true`, 2개 이상은 `ambiguous:true`(자동 선택 금지). `date_ymd` 가 null 이면 날짜 필터 없이 금액만(상한 500) + "날짜 미인식" 표시. 상수는 `lib/finance/reconcileConfig.ts` 한 곳.

**match**(트랜잭션): 거래·링크·전표 읽기 → 거래 이미 매칭 → 같은 전표면 200, 다르면 409 `ALREADY_MATCHED` / 전표가 다른 거래에 연결 409 `JOURNAL_ALREADY_MATCHED` / 순액 불일치 400 `MATCH_AMOUNT_MISMATCH`(수동 선택은 날짜 창 밖도 허용, `date_diff_days` 기록) → 쓰기: 거래 필드 + 링크 문서. 월 마감 검사 없음(기존 전표에 연결만).
**unmatch**: 링크 삭제 + 거래 필드 제거 + 반제와 무관. 거래의 `date_ymd` 월이 잠겼으면 409. `CREATED` 로 만든 전표는 풀어도 전표는 남음(역분개는 기존 화면).

**전표 생성 템플릿** (금액·날짜는 거래의 서버값, 클라이언트 금액 무시)

| template | 방향 | 전표 | 부수 기록 | 필수 |
|---|---|---|---|---|
| COLLECTION | DEPOSIT | 차 103 / 대 108 | `Collections` + `COL_` 원장(`clientLedger.ts:23-37`) | `client_id` |
| SUPPLIER_PAYMENT | WITHDRAWAL | 차 251(또는 253) / 대 103 | `BPAY_` 원장 | `supplier_id` |
| EXPENSE | WITHDRAWAL | 차 8xx 비용 / 대 103 | 없음 | `counter_account`(8로 시작, `accountChart.ts` 비용) |
상태는 `resolveEntryStatus(postingMode,'MANUAL')` — 은행 원본이 증빙이라 기본 모드에서 바로 POSTED(`ALL` 모드는 DRAFT). `assertMonthOpen(전표일)`. 같은 쓰기에서 거래 `journal_id`·링크 기록. 거래일 모르면 입력 `date`(형식 검증) 필수, 없으면 400 `BANK_DATE_UNKNOWN`.

## 6. 연령분석(원장 기준, 신규)
미결 항목(`remaining>0` 차 항목)을 `오늘(KST) − occurred_at` 일수로 구간 분류(구간 경계는 `arAging.ts:112-119` 를 `agingBucketOf(days)` 로 추출해 공유). 대 항목 중 미반제 잔액은 "미반제 수금·지급 N원" 별도 행 — **자동 상계하지 않아** 반제를 안 한 회사는 연령이 크게 보이고, 화면 배너가 FIFO 제안으로 안내한다. 기존 `/api/finance/aging`·대손충당금은 불변.

## 7. 오류 코드

| code | HTTP | 발생 |
|---|---|---|
| IDEMPOTENCY_KEY_REQUIRED / INVALID_INPUT / MATCH_AMOUNT_MISMATCH / TEMPLATE_DIRECTION_MISMATCH / BANK_DATE_UNKNOWN / ALLOCATION_EXCEEDS_REMAINING / CLIENT_ID_REQUIRED / CLIENT_MISMATCH | 400 | 헤더·형식·금액·방향·날짜·초과·거래처 미지정/불일치 |
| 403 / 404 | 403/404 | 권한 없음 / 거래·전표·원장·거래처 없음(타 회사 포함) |
| IDEMPOTENCY_KEY_REUSED / ALREADY_MATCHED / JOURNAL_ALREADY_MATCHED / PAYMENT_ALLOCATED / ALLOCATION_VOIDED / ACCOUNTING_MONTH_LOCKED | 409 | 키 재사용 / 거래·전표 이미 매칭 / 반제된 지급 취소 / 이미 해제된 반제 / 잠긴 달 |

## 8. 테스트할 변형 입력 (vitest, **실패 케이스는 모든 `set/update` 0회 단언**)

1. 부분 지급: 매입 100 + 지급 60 → 잔액 40, 반제 60 후 차 항목 remaining 40, 대 항목 remaining 0. 2. 과지급: 지급 130 > 매입 100 → 잔액 −30, 대 항목 30 이 `unappliedCredit`, 반제는 100 까지만(101 → 400).
3. 같은 금액 여러 건(원장): 금액 정확 일치 우선 제안, 동률은 오래된 순·id 순 결정적. 4. 같은 금액 통장 2건×전표 2건: 후보 2개·`ambiguous`·자동 저장 0회, 한 전표를 두 번째 거래에 매칭 → 409.
5. 이미 매칭된 거래 재매칭: 같은 전표 200, 다른 전표 409, unmatch 후 재매칭 가능. 6. 잠긴 달: 은행 전표 생성·수기 등록 409 쓰기 0회, 반제·match 는 통과, 잠긴 달 거래 unmatch 409.
7. 다른 회사 id(거래처·전표·거래·반제 refs) → 404 노출 없음. 8. 은행 엑셀: 같은 날 같은 금액·적요 2행 → 2문서, 같은 파일 재업로드 409, 겹치는 기간 다른 파일 → 기존 건 skip·매칭 필드 보존, `Date` 셀·`2026.08.04`·적요 `/` 처리.
9. 입고→원장 `PUR_` 1건·전표 id 일치, 전표 실패(월 잠김) 시 원장 0. 10. 지급 취소: `PAYREV`·반대 전표, 반제된 지급이면 409. 11. 반제 해제 후 `allocated_amount` 복원, 불변식 ②③ 속성 테스트. 12. 거래처 null 항목 반제 → 400. 13. 본문에 `amount`·`company_code` 를 넣어 보내도 무시.
