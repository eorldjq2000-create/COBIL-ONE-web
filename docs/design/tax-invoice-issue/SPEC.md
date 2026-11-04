# SPEC — 전자세금계산서 실발행 흐름 (TI-3)

## 1. 저장 위치

기존 `/api/finance/tax` 가 쓰는 `Companies/{cc}/TaxInvoices/{id}` 를 그대로 쓴다. 수정발행 문서도 같은 컬렉션에 새 문서로 만든다.
멱등 기록은 기존 `Companies/{cc}/IdempotentKeys/{sha256}` (generate-po 와 같은 컬렉션).

### 1-1. 새로 쓰는 필드 (TI-1 `schema.ts` 이름 그대로)

| 필드 | 값 |
|---|---|
| `provider` · `provider_env` | `POPBILL`·`MOCK` / `mock`·`test`·`live` |
| `mgt_key` · `mgt_key_type` | `{문서ID 20자}-{시도번호}` / `SELL` |
| `issue_type` | `NORMAL` · `MODIFY` |
| `issue_state` | `PENDING`(발행 요청 중) · `UNKNOWN`(결과 불명) · `UNKNOWN_REVIEW`(30분 넘게 불명) · `ISSUED` · `FAILED` · `CANCELED` |
| `nts_status` · `nts_confirm_no` · `nts_result_code` | 조회 결과 |
| `write_date` · `items` · `buyer_snapshot` · `supplier_snapshot` | 발행 당시 사본 |
| `modify_code` · `modify_idx` · `modify_group_id` · `org_invoice_id` · `org_nts_confirm_no` | 수정발행 |
| `issue_error` | `{ code, message }` — 사용자용 문구만(벤더 원문은 200자 절단) |
| `issue_attempt` · `issue_started_at_ms` · `issued_at` · `issue_window` | 시도 번호 · 경과 분 계산용 · 발행 시각 · `ON_TIME`/`LATE` |
| `nts_sync_due` | 크론 대상 여부(true 인 동안 조회) |
| `canceled_at` · `canceled_by` · `cancel_memo` | 발행취소 |
| `reconcile_state` | 승인번호 충돌 시 `CONFIRM_CONFLICT` |
| `no_dup_confirmed_by` · `no_dup_confirmed_at` | 중복 의심을 사용자가 확인하고 진행 |

옛 필드 `status` 는 `nts_status=SUCCESS` 에서 `SUCCESS`, 취소에서 `CANCELED` 로만 바꾼다(옛 화면·부가세 집계 호환).

## 2. 상태

```
(없음·FAILED) --발행--> PENDING --성공--> ISSUED --조회--> nts WAITING→SENT→SUCCESS|FAILED
                              --거부--> FAILED (새 관리번호로 다시 발행 가능)
                              --불명--> UNKNOWN --조회(30분↑ 미발견)--> UNKNOWN_REVIEW
ISSUED(nts SUCCESS 아님) --취소--> CANCELED
ISSUED(승인번호 있음) --수정발행--> 새 문서(MODIFY) 1~2장
```
조회 반영은 `applyProviderState`(단조 전이)만 쓴다. 팝빌 상태코드 600(발행취소)은 `ISSUED→CANCELED` 로 반영한다.

## 3. API

모든 쓰기: `verifyUser` → 대표·admin 또는 `canWriteFinance` → 지점 열람(`canSeeDoc`) → 분당 10회(`checkRateLimit`, uid 기준) → `Idempotency-Key` 헤더(8~128자 `[A-Za-z0-9_-]`) 필수.
오류 응답 `{ error: <코드>, code: <코드>, message: <사용자 문구>, detail? }`.

| 메서드 · 경로 | 본문 | 성공 |
|---|---|---|
| `POST /api/finance/tax/issue` | `invoice_id`, `buyer{corp_num,corp_name,ceo_name,addr,email?}`, `item_name?`, `confirm_duplicate?` | `{ success, invoice_id, issue_state, window, replay? }` |
| `POST /api/finance/tax/modify` | `invoice_id`(원본), `reason` 1~6, `input`(planModification 입력) | `{ success, group_id, documents:[{invoice_id, issue_state}] }` |
| `POST /api/finance/tax/cancel` | `invoice_id`, `memo`(1~100자) | `{ success, issue_state: 'CANCELED' }` |
| `POST /api/finance/tax/refresh` | `invoice_id` | `{ success, issue_state, nts_status, changed }` (멱등키 불필요 — 읽기 후 단조 반영) |
| `GET /api/finance/tax/provider-status` | — | `{ configured: boolean, testMode: boolean }` (불리언만) |
| `GET/POST /api/cron/tax-invoice-sync` | `Authorization: Bearer CRON_SECRET` | `{ scanned, changed, failed, skipped? }` |

### 3-1. 오류 코드

| 코드 | HTTP | 뜻 |
|---|---|---|
| `PROVIDER_NOT_CONFIGURED` | 503 | 운영 서버인데 팝빌 키·모드 없음 / 키 복호화 실패(`reason` 에 팩토리 코드) |
| `IDEMPOTENCY_KEY_REQUIRED` · `IDEMPOTENCY_KEY_REUSED` · `REQUEST_IN_PROGRESS` | 400 · 422 · 409 | 멱등 |
| `INVALID_INPUT` | 400 | 본문 검증 실패 |
| `INVOICE_NOT_FOUND` · `BRANCH_FORBIDDEN` | 404 · 403 | |
| `ISSUE_TYPE_NOT_SUPPORTED` | 400 | 매입(역발행) |
| `SUPPLIER_PROFILE_MISSING` · `BUYER_BIZ_NO_INVALID` · `SUPPLIER_BIZ_NO_INVALID` | 400 | 공급자(설정 > 회사 정보 `document_profile`) / 공급받는자 정보 |
| `ILLEGAL_STATE` | 409 | 허용되지 않는 전이(이미 발행·취소·진행 중 등) |
| `ISSUE_WINDOW_EXPIRED` · `WRITE_DATE_IN_FUTURE` | 409 · 400 | 기한 경과 / 미래 작성일 |
| `DUPLICATE_SUSPECTED` | 409 | 같은 사업자·작성일·공급가 발행 건 있음(`detail.ids`), `confirm_duplicate:true` 로 진행 |
| `INVOICE_BUILD_FAILED` | 400 | `toProviderInvoice`·`planModification` 거부(`detail.reason`) |
| `CANCEL_NOT_SUPPORTED` · `CANCEL_AFTER_NTS` | 501 · 409 | 공급자가 취소 미지원 / 국세청 전송 후(수정발행으로) |
| `PROVIDER_FAILED` | 502 | 공급자 확정 거부 — 문서는 `FAILED`, `detail.provider_code` |
| `PROVIDER_RESULT_UNKNOWN` | 202 | 결과 불명 — 문서는 `UNKNOWN`, 조회로 확정 |
| `RATE_LIMITED` | 429 | |

## 4. 키 없음 · 목

- `buildTaxProvider` 그대로 쓴다: `VERCEL_ENV` 가 production 이 아니면 **목**(provider_env `mock`, 배지 "시험 발행", 부가세 집계 제외). production 이면 `global_apis` 의 `popbill_id`·`popbill_auth_key_enc`·`popbill_mode`.
- production 에서 키·모드가 없으면 `PROVIDER_OFF`/`POPBILL_NOT_CONFIGURED`/`POPBILL_KEY_NOT_CONFIGURED`/`POPBILL_KEY_INVALID` → 모두 `PROVIDER_NOT_CONFIGURED`. 문서는 건드리지 않는다.
- 화면은 `provider-status.configured=false` 이면 발행 버튼 대신 대체 문구를 보여주고, 버튼을 눌러 같은 코드를 받아도 같은 문구를 토스트로 보여준다.

## 5. 2단계 쓰기

1. 트랜잭션 A: 멱등 문서 확인(DONE 이면 저장 결과 반환, IN_PROGRESS 면 409) → 문서·상태·기한·중복 검사 → `issue_state=PENDING`, 관리번호·사본 기록, 멱등 문서 IN_PROGRESS.
2. 공급자 호출(트랜잭션 밖, 쓰기 자동 재시도 없음).
3. 트랜잭션 B: 같은 관리번호인지 확인 후 결과 반영, 멱등 문서 DONE. 공급자 예외는 결과 불명으로 처리.

## 6. 크론

`/api/cron/tax-invoice-sync` — `isAuthorizedCron`. `collectionGroup('TaxInvoices').where('nts_sync_due','==',true).limit(50)` 를 차례로 조회해 반영. 키 없음이면 `skipped: 'PROVIDER_NOT_CONFIGURED'` 로 200. `vercel.json` 매일 1회(Hobby 제한), 필요하면 디스패처에 추가.

## 7. 필요한 색인(이 배치는 파일을 고치지 않는다)

- `TaxInvoices.nts_sync_due` 컬렉션 그룹 범위 단일 필드 색인(fieldOverrides).
- 중복 검사 `TaxInvoices.write_date ==` 는 컬렉션 범위 단일 필드 자동 색인으로 충분.
