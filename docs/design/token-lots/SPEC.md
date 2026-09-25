# SPEC — AI 토큰 유료/보너스 분리 (묶음·공용 차감·환불·만료)

> 짝 문서: PRD.md · FLOW.md · WIREFRAME.md · REVIEW.md. 사장님 확정안(2026-09-26, REVIEW §1) 기준.
> 코드 근거: MY-DB `8319897d`, COBIL-admin `2c94a55`. 줄 번호는 그 시점.

## 0. 현황 (2026-09-26 코드 조사, 읽기 전용)

### 0-1. 잔액을 바꾸는 곳 전부 (grep `ai_token_balance`·`ai_coins`, 두 저장소)
| # | 파일 | 동작 | 원장 | 멱등 | 비고 |
|---|---|---|---|---|---|
| C1 | MY-DB `src/app/api/crm/ocr/business-card/cardLockService.ts` | 명함 OCR −10 잠금 / 완료 / 실패 +10 | 최상위 `CoinTransactions`(USAGE PROCESSING→COMPLETED, REFUND) + `AiUsageLogs`(card_ocr ±10) | `IdempotencyKeys/{key}` `status:PROCESSING` | **`t.set(rateLimitRef)` 뒤에 `t.get(companyRef)`**(`:36,39`) — admin SDK는 쓰기 뒤 읽기를 거부한다 → 이 경로는 매번 예외일 가능성(REVIEW R6). `?? 10000` 검사 후 `increment(-10)` |
| C2 | MY-DB `src/app/api/finance/journal/ocr/journalOcrCoinService.ts` | 영수증 OCR −10 / 완료 / 실패 +10 | 최상위 `CoinTransactions` | `IdempotencyKeys` | `?? 10000` 검사 후 `increment(-10)`(필드 없으면 −10) |
| C3 | MY-DB `src/app/api/finance/tax/ocr/ocrTransactions.ts` | 세금 OCR −10 / 완료 / 실패 +10 | 최상위 | `IdempotencyKeys` | 같음. 호출 `tax/ocr/route.ts:61,97,108` |
| C4 | MY-DB `src/app/api/cron/sweep-ocr-jobs/route.ts` | 1분 넘은 `PROCESSING` 키 → +10 고정 | 최상위 REFUND | 키 `status` 재검사 | `minutely-dispatcher`(vercel.json `0 0 * * *` = 매일 09:00 KST)가 호출 |
| C5 | MY-DB `src/app/api/finance/journal/ocr-submit/route.ts` | 영수증 보관 −100 | 최상위 `RECEIPT_OCR_STORAGE` + `AiUsageLogs` | `IdempotencyKeys`(**`status` 없음** → 청소 크론 대상 아님) | 검사 `?? 0`. 186줄 |
| C6 | MY-DB `src/app/api/finance/journal/extend/route.ts` | 전표 보관연장 −N(할인) + `journal_extension_credits` +count | 최상위 `JOURNAL_EXTENSION` | 없음 | `?? 0` |
| C7 | MY-DB `src/app/api/qms/attachments/extend/route.ts` | QMS 첨부 연장 −N + credits | 최상위 | 없음 | `?? 0` |
| C8 | MY-DB `src/app/api/hr/recruiting/route.ts` `DEDUCT_AI_COIN` | −100 | 없음 | 없음 | 필드 없으면 **절댓값 9900**, 있으면 increment. 191줄 |
| C9 | MY-DB `src/app/api/summarize/route.ts` | AI 요약 **성공 뒤** −10 | `AiUsageLogs`만 | 없음 | 사전검사 `?? 10000`, 차감 실패는 경고 로그만(무료 사용) |
| C10 | MY-DB `src/app/api/ai/advanced/route.ts` | 스트리밍 **전** −10 | `AiUsageLogs`만 | 없음 | `currentTokens - 10` **절댓값** set |
| C11 | MY-DB `src/app/api/settings/audit-logs/subscribe/route.ts` | 감사로그 30일 구독 −cost | 최상위 `AUDIT_LOG_SUBSCRIPTION` | 없음 | **`ai_coins` 필드**를 본다(항상 0 → 늘 부족) |
| G1 | MY-DB `src/app/api/portone/webhook/paymentProcessor.ts` `processAiTokenPurchase` | 구매 +N | **하위** `Companies/{cc}/CoinTransactions` PURCHASE(`price`, `payment_id`) | `processedPayments/{paymentId}` | `payments` 컬렉션은 안 씀 |
| G2 | COBIL-admin `src/app/api/admin/companies/[code]/route.ts:114-141` `GRANT_TOKENS` | +amount(1~1,000,000) | 없음(감사로그 `GRANT_AI_TOKENS`만) | 없음 | `currentAiTokenBalance()+amount` 절댓값 |
| G3 | COBIL-admin `src/app/api/admin/create-company/route.ts:58` | 신규 회사 10000 | 없음 | 회사 존재 검사 | |
| G4 | MY-DB `src/app/api/auth/register-master/route.ts:64`, `src/app/api/companies/create-personal/route.ts:26` | 회사 생성 | — | — | **필드 안 씀** → 읽는 쪽 `?? 10000`에 기댐 |

- 죽은 코드: `src/services/ocrCoinRefund.ts`(`aiOcrCoins` 증가, 호출 0건) — 이번 범위 밖.
- 읽는 곳(바꾸지 않음): `ai/usage/route.ts:26`, `contexts/auth/buildAppUser.ts:71-72,117`, `DashboardContent.tsx:117`, `JournalEntriesContent.tsx:83`, `BillingOverview.tsx:20`, `CoinConfirmContext.tsx:42`, `hooks/meetingRoom/useMeetingAiSummary.ts:52`(클라가 회사 문서 직접 읽음), `hooks/useRecruitingAts.ts:35`.

### 0-2. 그 밖의 근거
| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 구매 준비 | `PendingPayments/{paymentId}` `{type:'ai_token_purchase', tokenAmount, amount(서버 계산 원), unit_price(pricePerToken, 할인 전), amount_source:'server'}` | `prepare-token-purchase/route.ts:67-78` |
| 가격 | `SystemConfig/Pricing` `pricePerToken`(기본 1.5), 1k/3k/5k 할인율. 결제액 = `floor(tokens × price × (1−할인))` → **실제 단가 = amount / tokenAmount(소수 가능)** | `tokenPricing.ts:8-39` |
| 웹훅 | PortOne 단건 조회 → `PAID`·금액 대조 → `ai_token_purchase` 분기 | `webhook/route.ts:62-99`, `paymentResolver.ts:69-78` |
| verify 경로 | 토큰 구매 확정 거부(웹훅 전용) | `verify/route.ts:71-73` |
| 결제 ID | 클라가 `tokens_${Date.now()}` 생성, `customerId: uid` | `usePackageTokenPayment.ts:30,54`, `useBillingPaymentActions.ts:145` |
| 관리자 웹훅 | **COBIL-admin에도 PortOne 웹훅이 있다.** `payments` 문서를 쓰고, `processedPayments`가 없으면 **구독을 1개월 연장**하고 `processedPayments`를 쓴다 — `PendingPayments.type`을 안 본다 | COBIL-admin `src/app/api/portone/webhook/route.ts:95-190` (198줄) |
| 관리자 PG 취소 | `cancelPaymentV2(paymentId, reason)` — **전액 취소만**(amount 인자 없음). 재시도 복구 `cancelPortOneWithRecovery`(PG_REQUESTED면 조회 후 이미 취소됐는지 확인) | COBIL-admin `src/lib/portone.ts:30-50`, `src/lib/billing/refundModules.ts:127-148` |
| PortOne 부분취소 | `POST /payments/{id}/cancel` 본문 `amount`(생략 시 전액), `currentCancellableAmount`(불일치 시 거절 — 동시·재시도 보호), `reason` 필수 | developers.portone.io/api/rest-v2/payment (2026-09-26 확인) |
| 알림 | `NotificationTriggerService.sendNotification(cc, {title,message,type,link?,recipients?}, t?)` → `Companies/{cc}/Notifications`, `recipients` 없으면 회사 관리자 브로드캐스트. 이메일·문자 발송 코드 없음 | `src/services/notification-trigger.service.ts:16-31`, grep `resend|nodemailer|sendMail` 0건 |
| 크론 인증 | `isAuthorizedCron(req)`(CRON_SECRET, timingSafeEqual, fail-closed) | `src/lib/cronAuth.ts:12` |
| 규칙 | `Companies/{cc}/{document=**}` 쓰기 금지만(`:5-8`). 하위 `CoinTransactions`·`TokenLots` 읽기 규칙 없음 → 클라 거부. 최상위 `CoinTransactions` 매치 없음 → 거부. 헬퍼 `belongsToCompany`, `getPermissionLevel`(master 99, 대표 99, 부장 7…) | `firestore.rules:5-8,158-174,198` |
| 규칙 동일성 | 두 저장소 `firestore.rules`·`firestore.indexes.json` **바이트 동일**(`cmp` 2026-09-26) | parity 게이트 `scripts/harness/rules-parity.mjs:58` |
| 인덱스 | `CoinTransactions` 복합 인덱스 없음 | `firestore.indexes.json` grep 0건 |
| 사용량 로그 | `addAiUsageLog(writer, companyRef, {feature, tokens, uid, meta})` → `Companies/{cc}/AiUsageLogs`, feature `summarize｜ai_advanced｜journal_ocr｜card_ocr` | `src/lib/ai/aiUsageLog.ts:3,24-60` |
| KST | `kstEndOfDayAfter(from, {months?, days?})` — KST 날짜로 옮겨 월·일을 더하고 23:59:59.999 KST | MY-DB `src/lib/kst.ts:12-21`, COBIL-admin `src/lib/kst.ts:7` |
| 운영 스크립트 형식 | `.env.local`에서 admin 자격증명, 기본 dry-run, `--apply`, 회사별 JSON 백업, 적용 뒤 재조회 검증 | `_tools/ops/account-chart-migrate.mjs` |
| 줄 수(line-guard = 줄바꿈+1 기준 래칫) | MY-DB 기준선 28, COBIL-admin 26. 경계: MY-DB `hr/recruiting/route.ts` 191, `ocr-submit/route.ts` 186, `ai/advanced/route.test.ts` 189, `portone/webhook/route.test.ts` 181, `paymentProcessor.test.ts` 172 / COBIL-admin `portone/webhook/route.ts` 198, `companies/[code]/route.test.ts` 170, `useCompanies.ts` 294(이미 초과) | `scripts/harness/baseline.json` |

**모름(추측 금지 — 이관 dry-run이 보고)**: 실제 토큰 구매가 있는 회사 수, 필드 없는 회사 수, 음수 잔액 회사 수, PortOne 콘솔에 등록된 웹훅 URL(MY-DB·COBIL-admin·둘 다). 앞의 셋은 배치 M dry-run 표로, 마지막은 사장님 콘솔 확인(REVIEW §3).

## 1. 데이터 모델 (두 앱의 계약)

### 1-1. 묶음 `Companies/{cc}/TokenLots/{lotId}` — 신규
```ts
{
  kind: 'PAID' | 'BONUS';
  source: 'PURCHASE' | 'ADMIN_GRANT' | 'SIGNUP' | 'MIGRATION' | 'CONTRACT' | 'RESTORE';
  granted: number;            // 정수 ≥ 1
  remaining: number;          // 0 ≤ remaining ≤ granted (RESTORE 반환 때도 granted 넘지 않음 — §2-3)
  paid_won: number | null;    // PAID: 이 묶음에 실제 결제된 원(PG amount.total). BONUS: null. CONTRACT: 계약 금액(모르면 null)
  unit_price_won: number | null; // 표시용 = paid_won / granted (소수). 계산엔 쓰지 않는다(§2-4는 paid_won·granted만)
  purchased_at: Timestamp;    // 구매·지급·이관 시각
  expires_at: Timestamp | null; // §2-1. null = 만료 없음(CONTRACT)
  payment_id: string | null;  // PortOne paymentId (PURCHASE, 이관 PAID)
  status: 'ACTIVE' | 'DEPLETED' | 'REFUND_PENDING' | 'REFUNDED' | 'EXPIRED';
  notice_sent_at: Timestamp | null;   // 만료 30일 전 알림 1회 표시
  expired_tokens?: number; expired_at?: Timestamp;
  refund_request_id?: string; refunded_tokens?: number; refund_won?: number; refunded_at?: Timestamp;
  grant_reason?: string; granted_by?: string;   // ADMIN_GRANT·CONTRACT: 관리자 이메일
  idempotency_key?: string;
  migration?: { raw_balance: number | null, note: string };   // MIGRATION·이관 PAID만
  created_at: Timestamp; updated_at: Timestamp;
}
```
- 결정적 ID(멱등): 구매 `PAY_{paymentId}`, 관리자 지급 `GRANT_{idempotency_key}`, 가입 `SIGNUP`, 이관 보너스 `MIGRATION`, 이관 유료 `PAY_{paymentId}`, 반환 대체 `RESTORE_{ledgerId}`.
- `DEPLETED` = 남은 0(활성 조회에서 빠지게). 반환이 오면 다시 `ACTIVE`.
- 클라 접근 없음(규칙 추가 안 함 — 화면은 §5-1 API로 읽는다).

### 1-2. 회사 문서 `Companies/{cc}` — 필드
| 필드 | 뜻 |
|---|---|
| `ai_token_balance` (기존) | **이관된 회사**: `ACTIVE` 묶음 `remaining` 합 — 묶음을 바꾸는 모든 트랜잭션이 다시 계산해 **절댓값으로** 쓴다(증분 아님 → 어긋날 수 없음). **이관 전 회사**: 지금처럼 단일 잔액 |
| `token_lots_migrated_at` (신규) | 있으면 묶음 모드, 없으면 레거시 모드(§2-5). 이관 스크립트·신규 가입이 설정. **이 필드가 배포 순서 문제를 없애는 스위치다** |
| `token_contract_mode` (신규) | `'STANDARD'`(없음과 같음) \| `'INVOICED'`. 관리자만 설정. `INVOICED` = 자동 만료·만료 알림·환불 요청 없음(계약서 우선) |
| `token_contract_note`, `token_contract_set_by`, `token_contract_set_at` | 계약 번호·메모, 관리자 이메일, 시각 |

### 1-3. 원장 `Companies/{cc}/CoinTransactions/{id}` — 기존 하위 컬렉션을 정본으로
```ts
{
  type: 'PURCHASE' | 'GRANT' | 'SIGNUP' | 'CONTRACT' | 'MIGRATION' | 'USAGE' | 'REFUND' | 'EXPIRE'
      | 'REFUND_REQUEST' | 'REFUND_CANCEL' | 'REFUND_PAID'
      | 'RECEIPT_OCR_STORAGE' | 'JOURNAL_EXTENSION' | 'QMS_ATTACHMENT_EXTENSION' | 'AUDIT_LOG_SUBSCRIPTION'
      | 'AI_SUMMARY' | 'AI_ADVANCED' | 'RECRUITING_AI';
  amount: number;            // 부호 있는 토큰(차감 −, 적립·반환 +). REFUND_REQUEST는 −(동결), REFUND_CANCEL은 +
  status: 'PROCESSING' | 'COMPLETED' | 'FAILED';   // OCR 흐름만 PROCESSING→COMPLETED|FAILED, 나머지 COMPLETED
  description: string;       // 고정 문구(기존 문구 유지)
  uid: string | null;        // 행위자. 크론 = null
  allocations: { lot_id: string; kind: 'PAID' | 'BONUS'; amount: number }[];  // 레거시 모드 = []
  balance_after: number;
  restores?: string;         // REFUND(반환)일 때 원래 원장 ID
  idempotency_key?: string; ref?: { type: string; id: string };
  legacy?: true;             // 레거시 모드에서 쓴 기록
  migrated_from?: string;    // 이관 때 최상위에서 복사한 기록: 'CoinTransactions/{id}'
  created_at: Timestamp;
}
```
- 구매 원장에서 `price`는 **빼고**(권한 7 이상 직원도 읽으므로) 금액은 묶음에만 둔다. 옛 PURCHASE 문서의 `price`는 그대로 둔다(몇 건 안 됨, 규칙상 권한 7 이상만).
- 최상위 `CoinTransactions`는 더 쓰지 않는다. 옛 문서는 이관 때 복사만 하고 지우지 않는다.

### 1-4. 환불 요청 `TokenRefundRequests/{cc}_{lotId}` — 최상위 신규(서버 전용, 규칙 매치 없음 → 클라 거부)
```ts
{ company_code, lot_id, payment_id, paid_won, granted,
  tokens: number,            // 요청 시각의 remaining(동결된 수량)
  rule: 'FULL_7D' | 'PARTIAL_90', quote_won: number,
  status: 'REQUESTED' | 'PG_REQUESTED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED',
  requested_by, requested_at, idempotency_key,
  processed_by?, processed_at?, reject_reason?, pg_cancellation_id?, pg_cancelled_at?,
  history: { status, at, by, reject_reason? }[]   // 반려·취소 뒤 재요청 때 이전 결과를 밀어 넣음(최대 5)
}
```
- 최상위에 두는 이유: 관리자 목록이 `where('status','==','REQUESTED')` 단일 필드 조회로 끝난다(하위 컬렉션이면 컬렉션그룹 인덱스 예외를 두 저장소 인덱스 파일에 추가해야 함).

### 1-5. 발행잔액 스냅샷 `AdminMetrics/token_liability` — 최상위 신규(서버 전용)
`{ paid_outstanding_won, paid_outstanding_tokens, paid_lots, companies, computed_at, run_date /*KST YYYY-MM-DD*/ }`. MY-DB 크론이 매일 쓰고 COBIL-admin이 읽는다.

### 1-6. `IdempotencyKeys/{key}` (기존, OCR) — 필드 추가
`ledger_id`, `tokens`(차감 수), `company_code`(이미 있는 `companyCode`와 함께 — 청소 크론이 둘 다 읽음, `sweep-ocr-jobs/route.ts:37`).

## 2. 규칙 (순수 함수, MY-DB `src/lib/tokens/tokenPolicy.ts`)

### 2-1. 상수·만료
```ts
PAID_VALID_MONTHS = 60; BONUS_VALID_MONTHS = 12; REFUND_FULL_DAYS = 7;
REFUND_RATE_NUM = 9n; REFUND_RATE_DEN = 10n; EXPIRY_NOTICE_DAYS = 30;
DEFAULT_SIGNUP_TOKENS = 10000;   // 사장님 결정 기본값(ai/usage/route.ts:25 주석), COBIL-admin DEFAULT_AI_TOKEN_BALANCE와 같은 값
expiresAtFor(kind, from) = kstEndOfDayAfter(from, { months: kind === 'PAID' ? 60 : 12 })
```
- 2024-02-29 구매 → `setUTCMonth` 넘김으로 2029-03-01 만료(하루 더, 고객 유리) — 테스트로 고정.

### 2-2. 차감 계획 `planConsumption(lots, amount)`
- 대상: `status === 'ACTIVE' && remaining > 0`.
- 정렬: `kind` BONUS 먼저 → `expires_at` 오름차순(null은 맨 뒤) → `purchased_at` 오름차순 → `id`.
- 앞에서부터 `min(remaining, 남은 요청)`씩. 합이 부족하면 `INSUFFICIENT_TOKENS`(부분 차감 없음).
- 반환 `{ allocations, after: Map<lotId, remaining> }`.
- **이 함수는 만료 여부를 보지 않는다**(만료는 크론이 상태로 바꾼다). ponytail: 크론이 하루 1번이라 만료 당일 09:00 KST 크론 전까지는 만료 시각이 지난 묶음도 쓰인다 — 고객 유리 방향, 최대 9시간. 불만이 나오면 `expires_at > now` 조건 한 줄.

### 2-3. 반환 계획 `planRestore(allocations, lotsById, now)`
- 각 배분에 대해 원래 묶음이 `ACTIVE`/`DEPLETED`이고 `expires_at`이 없거나 `> now`면 그 묶음에 `remaining += amount`(상한 `granted`), 상태 `ACTIVE`.
- 아니면(만료·환불대기·환불완료·삭제) 그 수량을 모아 **새 보너스 묶음 `RESTORE_{ledgerId}`**(12개월). 유료였던 토큰이라도 이미 환불·만료된 묶음이면 다시 유료로 살리지 않는다(환불받은 돈 + 토큰 이중 가치 방지).
- 레거시 원장(`allocations: []`)을 이관된 회사에서 반환하면 전량 `RESTORE` 보너스(이관 전 잠금이 이관 뒤 실패한 경우).

### 2-4. 환불 견적 `quoteRefund(lot, now)` (COBIL-admin에 같은 함수 복사, 두 쪽 테스트 표 동일)
| 조건 | 결과 |
|---|---|
| `kind !== 'PAID'` | `NOT_REFUNDABLE_BONUS` |
| `payment_id` 없음(CONTRACT·이관 추정분) | `NO_PAYMENT` |
| `status` ∉ {`ACTIVE`, `DEPLETED`} | `INVALID_STATE` |
| `remaining === 0` | `NOTHING_TO_REFUND` |
| `expires_at ≤ now` | `EXPIRED` |
| `now ≤ kstEndOfDayAfter(purchased_at, {days: 7})` **그리고** `remaining === granted` | `{ rule:'FULL_7D', won: paid_won }` |
| 그 밖 | `{ rule:'PARTIAL_90', won: Number(BigInt(remaining) × BigInt(paid_won) × 9n / (BigInt(granted) × 10n)) }` (버림) |
- 회사가 `INVOICED`면 API가 먼저 `CONTRACT_TERMS`로 거부(함수 밖).
- 견적은 **요청 시각**으로 계산해 저장하고, 승인 때 다시 계산하지 않는다(요청 뒤 묶음이 동결되므로 수량이 안 바뀐다. 7일 경계를 관리자 처리 지연으로 넘기면 고객 불리 → 요청 시각 기준).

### 2-5. 모드
- `migrated = Boolean(company.token_lots_migrated_at)`.
- **레거시**: 잔액 = `ai_token_balance ?? 10000`(음수면 그대로), 차감 = 절댓값 `잔액 − n`, 반환 = 절댓값 `잔액 + n`, `allocations: []`, `legacy: true`. → 필드 없는 회사의 −10 결함이 여기서 고쳐진다(9990).
- **묶음**: §2-2·§2-3 + `ai_token_balance = Σ ACTIVE remaining`.

## 3. 공용 함수 (MY-DB `src/services/tokens/tokenLedger.ts`) — 모든 소비처가 이것만 쓴다
```ts
readTokenState(t, db, cc): Promise<TokenState>
  // t.get(companyRef) + t.get(lotsRef.where('status','==','ACTIVE')). 반드시 호출자의 첫 쓰기 전에.
  // 회사 없음 → TokenError('COMPANY_NOT_FOUND')
writeConsume(t, db, state, req): { ledgerId, allocations, balanceAfter }
  // req = { amount: int ≥ 1, type, description, uid, status?: 'PROCESSING'|'COMPLETED',
  //         idempotency_key?, ref?, usage?: { feature: AiFeatureType, meta? } }
  // 부족 → TokenError('INSUFFICIENT_TOKENS') (쓰기 0회 — 쓰기 전에 계획부터 세운다)
readRestoreState(t, db, cc, ledgerId | null): Promise<RestoreState>
  // 회사, 원 원장(없으면 null → 레거시 반환), 배분된 묶음들(getAll), ACTIVE 묶음 조회
writeRestore(t, db, rs, req): { restored, ledgerId }
  // req = { amount /*원장 없을 때만*/, description, uid, finalStatus: 'FAILED' }. 원 원장이 이미 FAILED면 아무것도 안 함
writeGrant(t, db, state, lot: { id, kind, source, granted, paid_won, purchased_at, expires_at, payment_id, ... }, ledger): { lotId, ledgerId }
  // 레거시 회사에 PURCHASE·GRANT가 오면 묶음을 만들지 않고 잔액만 + 원장(legacy) — 이관 스크립트가 나중에 processedPayments로 묶음을 만든다
consumeTokens(db, cc, req) / restoreTokens(db, cc, ledgerId, req)   // runTransaction 래퍼(단순 소비처용)
class TokenError extends Error { code: 'INSUFFICIENT_TOKENS'|'COMPANY_NOT_FOUND'|'INVALID_AMOUNT' }
```
- 원장 문서 ID는 `db.collection(...).doc()`로 **트랜잭션 함수 안에서** 새로 뽑는다(재시도마다 새 ID여도 커밋은 1번).
- `usage`가 있으면 기존처럼 `addAiUsageLog(t, companyRef, {feature, tokens, uid, meta})`(C1·C2·C5·C9·C10의 월별 사용량 화면 유지).
- 트랜잭션 목 테스트는 get/set/update 순서를 기록해 **쓰기 뒤 get이면 실패**시킨다(budget-execution과 같은 방식).

### 3-1. OCR 잠금 공용화 (MY-DB `src/services/tokens/ocrTokenLock.ts`) — C1·C2·C3·C4를 대체
```ts
acquireOcrLock(db, { cc, idempotencyKey, uid, description, usageFeature?: 'card_ocr'|'journal_ocr', rateLimitUid?: string })
  // tx: (rateLimitUid면) get RateLimits/{uid} → readTokenState → [쓰기] rate set → IdempotencyKeys t.create({status:'PROCESSING', created_at, company_code, companyCode, uid, ledger_id, tokens:10})
  //     → writeConsume({amount:10, type:'USAGE', status:'PROCESSING', idempotency_key, usage})
  // 반환 { ledgerId }. 오류 코드: 'RATE_LIMIT_EXCEEDED' | 'INSUFFICIENT_TOKENS' | 기존 create 충돌(ALREADY_EXISTS)
completeOcrLock(db, cc, idempotencyKey)       // 키 PROCESSING → COMPLETED, 원장 COMPLETED
refundOcrLock(db, cc, idempotencyKey, { description, keyStatus: 'FAILED'|'REFUNDED' })
  // tx: get 키 → PROCESSING 아니면 끝 → readRestoreState(키.ledger_id ?? null) → [쓰기] 키 status, writeRestore(amount: 키.tokens ?? 10)
  // 카드 OCR은 기존처럼 addAiUsageLog(card_ocr, −10, meta.status 'REFUND')
```
- 문구는 기존 그대로: '명함 OCR 분석', '영수증 OCR 분석', 세금 OCR 기존 문구, '문서 분석 시스템 오류 환불', '타임아웃 유령 작업 자동 환불'.
- 청소 크론(C4): 조회·병렬 처리는 그대로, 트랜잭션 본문을 `refundOcrLock(..., {keyStatus:'REFUNDED'})`로. 배포 전에 생긴 키(`ledger_id` 없음)는 `tokens ?? 10`으로 레거시 반환.
- 명함 OCR의 **쓰기 뒤 읽기**(C1 비고)는 이 순서로 고쳐진다.

### 3-2. 소비처 전환표
| 소비처 | 바뀐 뒤 | 동작 차이 |
|---|---|---|
| C1·C2·C3 | 라우트가 `ocrTokenLock` 3함수 호출, 기존 3개 서비스 파일 **삭제** | 원장 위치(하위), 원래 묶음 반환. 응답·상태코드 동일(402 문구 유지) |
| C4 | 위 §3-1 | 반환 수량을 키에서 읽음 |
| C5 | 사전 검사 `?? 0` → `readTokenState` 기반 동일 검사(트랜잭션 전 조회는 `getBalanceForPrecheck(db, cc)` 한 줄 헬퍼), 트랜잭션 안 `writeConsume({amount:100, type:'RECEIPT_OCR_STORAGE', ref:{type:'JOURNAL_ENTRY', id}, usage:{feature:'journal_ocr'}})`. 멱등 키 로직 그대로 | 필드 없는 회사: 지금은 `?? 0`이라 거부 → 이후 10000 기본값으로 허용(사장님 기본값과 일치) |
| C6·C7 | tx: `readTokenState` → credits 증가 + `writeConsume({type:'JOURNAL_EXTENSION'｜'QMS_ATTACHMENT_EXTENSION'})` | 같은 차이(`?? 0` → 기본값) |
| C8 | `consumeTokens({amount:100, type:'RECRUITING_AI'})`, `INSUFFICIENT_TOKENS` → 402 기존 문구 | 원장 생김. 필드 없음 9900은 같음 |
| C9 | 사전 검사 유지(헬퍼), 성공 뒤 `consumeTokens({amount:10, type:'AI_SUMMARY', usage:{feature:'summarize'}})`, 실패는 지금처럼 경고 로그만 | 원장 생김 |
| C10 | 트랜잭션을 `consumeTokens({amount:10, type:'AI_ADVANCED', usage:{feature:'ai_advanced'}})`로, 부족 → 402 | 절댓값 덮어쓰기 제거 |
| C11 | `ai_coins` → 공용 함수(`type:'AUDIT_LOG_SUBSCRIPTION'`), 같은 트랜잭션에서 `audit_logs_expiry` 갱신. 설정 문서 get은 `readTokenState` 전에 | **결함 수정: 구독이 실제로 된다** |
| G1 | `processAiTokenPurchase` → tx: `processedPayments` get → `readTokenState` → [쓰기] pending SUCCESS, processedPayments, `writeGrant(PAY_{paymentId}, PAID, PURCHASE, granted: tokenAmount, paid_won: amount, purchased_at: now, expires_at: +60개월, payment_id)` + 원장 PURCHASE | 멱등 그대로 |
| G2·G3 | COBIL-admin §6 | |
| G4 | 회사 생성과 같은 트랜잭션(또는 `create-personal`은 배치)에서 `SIGNUP` 보너스 10000 묶음 + `ai_token_balance: 10000` + `token_lots_migrated_at` + 원장 SIGNUP | 새 회사는 태어날 때부터 묶음 모드 |

## 4. 트랜잭션·멱등 요약
| 경로 | 트랜잭션 읽기(순서) | 쓰기 | 멱등 근거 |
|---|---|---|---|
| 차감(공용) | 회사 → ACTIVE 묶음 | 묶음 N, 회사 잔액, 원장, (사용량 로그) | 호출자 것(OCR 키·ocr-submit 키). 그 밖 C6~C11은 지금도 멱등 없음 — 유지 |
| OCR 반환 | 키 → 원장 → 배분 묶음 → 회사 → ACTIVE 묶음 | 키 status, 묶음, (RESTORE 묶음), 회사, 반환 원장, 원 원장 FAILED | 키 `PROCESSING` 조건(기존) + 원 원장 FAILED면 무동작 |
| 구매 | processedPayments → 회사 → ACTIVE | pending, processed, 묶음 `PAY_`, 회사, 원장 | `processedPayments`(기존) + 결정적 묶음 ID |
| 가입 | 회사(존재 검사) | 회사, `SIGNUP` 묶음, 원장 | 회사 존재 검사(기존) |
| 환불 요청(§5-2) | 요청 문서 → 회사 → 대상 묶음 → ACTIVE | 묶음 `REFUND_PENDING`, 회사 잔액, 요청 문서, 원장 REFUND_REQUEST | 요청 문서 ID 결정적 + 상태: `REQUESTED`/`PG_REQUESTED`면 기존 응답 반환 |
| 요청 취소 | 요청 → 회사 → 묶음 → ACTIVE | 요청 CANCELLED, 묶음 ACTIVE(또는 만료 지났으면 그대로 두고 크론이 만료), 잔액, 원장 REFUND_CANCEL | 상태 조건 |
| 만료(§7) | 회사 → ACTIVE 묶음 | 묶음 EXPIRED, 회사 잔액, 원장 EXPIRE, 알림, `notice_sent_at` | 상태·`notice_sent_at` 조건(재실행 무해) |

## 5. MY-DB API (전부 `verifyUser` → 회사코드는 토큰 사용자 문서에서. zod 스키마 선행: `src/validators/aiTokens.schema.ts`(신규, T4) — `DocId`·`IdemKey`는 budget.schema와 같은 정의)

### 5-1. `GET /api/ai/tokens` (신규) — 설정 화면 묶음 표
- 권한: 회사원 전원 조회 가능, **견적·결제액은 대표(`role==='master'`)에게만** 싣는다.
- 읽기: 회사 문서, `TokenLots` 전체(회사당 수십 개 — `orderBy('purchased_at','desc').limit(100)`, 단일 필드), 대표면 `TokenRefundRequests where company_code == cc`(단일 필드).
- 응답
```ts
{ migrated: boolean, contract_mode: 'STANDARD'|'INVOICED', balance: number,
  totals: { paid: number, bonus: number },
  next_expiry: { date: 'YYYY-MM-DD', tokens: number } | null,
  lots: [{ id, kind, source, granted, remaining, status, purchased_on, expires_on: string|null,
           paid_won?: number, refund?: { eligible: boolean, rule?, quote_won?, reason?: string,
                                         request?: { status, quote_won, requested_at } } }] }
```
- 이관 전 회사: `migrated:false`, `lots:[]`, 화면은 "이관 준비 중" 한 줄 + 잔액만.

### 5-2. `POST /api/ai/tokens/refund-requests` · `DELETE` (신규)
- 대표만(`role==='master'`), 아니면 403·쓰기 0회. `INVOICED` → 409 `CONTRACT_TERMS`.
- POST zod `{ lot_id: DocId, idempotency_key: uuid }.strict()` → §4 트랜잭션. `quoteRefund` 실패 코드는 400 그대로(`NOT_REFUNDABLE_BONUS`…). 응답 `{ request_id, rule, quote_won, tokens, status }`.
- DELETE `?lot_id=` → `REQUESTED`일 때만 취소(`PG_REQUESTED` 이후는 409 `REFUND_IN_PROGRESS`).
- 커밋 뒤 WORM 1건(`TOKEN_REFUND_REQUEST`/`TOKEN_REFUND_CANCEL`).
- 로직은 `src/services/tokens/tokenRefundRequest.ts`, 라우트는 zod + 호출만.

### 5-3. `GET /api/cron/token-lots` (신규, `isAuthorizedCron`) — §7. `minutely-dispatcher`가 `sweep-ocr-jobs` 다음에 호출(새 vercel.json 항목 없음).

### 5-4. 바뀌는 기존 화면·라우트
| 파일 | 변경 |
|---|---|
| `src/components/settings/AiCoinHistorySection.tsx` | `collection(db,'Companies',cc,'CoinTransactions')`, `orderBy('created_at','desc'), limit(50)`(단일 필드 → 자동 인덱스). 새 유형 라벨(t 키). 권한 거부 오류면 "권한이 없습니다" 문구 |
| `src/components/settings/AiTokenLotsSection.tsx` (신규) | W1 |
| `src/app/[lang]/settings/components/SettingsPageContent.tsx` | 'ai' 탭에 섹션 1줄 |
| `src/app/[lang]/billing/components/PackageBillingSummary.tsx`, `src/app/[lang]/settings/billing/components/ModuleSelectionAndTokenPurchase.tsx` | 결제 버튼 위 고지 문구(W3) |
| `src/components/legal/TermsContent.tsx`, `RefundContent.tsx` | REVIEW §5 조항 |

## 6. COBIL-admin
### 6-1. 복사 모듈 `src/lib/tokens/tokenLots.ts` (신규)
- §1 타입, §2-1 상수(`BONUS_VALID_MONTHS`, `PAID_VALID_MONTHS`), `quoteRefund`(§2-4 복사), `readActiveLots(t, companyRef)`, `writeLotGrant(t, companyRef, state, lot, ledger)`(MY-DB `writeGrant`와 같은 규칙: 레거시 회사면 잔액만 + 원장), `TOKEN_LIABILITY_ALERT_WON = 2_000_000_000`.
- 두 저장소 테스트에 **같은 견적 표**(S5 수치 포함)를 둔다 — 한쪽만 고치면 다른 쪽 표와 어긋나 검수에서 보인다.

### 6-2. `PATCH /api/admin/companies/[code]`
- `GRANT_TOKENS` 본문 `{ amount: 1..1,000,000 정수, idempotency_key: uuid, reason: 1~200자, kind?: 'BONUS'|'CONTRACT', paid_won?: 정수≥0, expires_on?: 'YYYY-MM-DD'|null }`.
  - `kind:'CONTRACT'`는 회사가 `INVOICED`일 때만(아니면 400 `NOT_INVOICED`). 묶음 `PAID`/`CONTRACT`, `payment_id:null`, `expires_at` = `expires_on` KST 말일 또는 null.
  - 기본 `BONUS`/`ADMIN_GRANT`, 12개월.
  - tx: 묶음 `GRANT_{key}` get → 있으면 `{duplicate:true}` 200·쓰기 0회 → 회사 → ACTIVE → 쓰기. 커밋 뒤 감사로그 `GRANT_AI_TOKENS`(before/after, kind, reason, key).
- `SET_TOKEN_CONTRACT_MODE` 신규 `{ mode:'STANDARD'|'INVOICED', note?: ≤200자 }` → 회사 필드 3개 + 감사로그 `SET_TOKEN_CONTRACT_MODE`. **superAdmin만**(기존 CODEF 설정과 같은 등급, `verifyAdmin` 세션의 superAdmin).
- 로직은 `src/lib/tokens/tokenAdminActions.ts`(신규)로 — 라우트 152줄 유지.
### 6-3. `POST /api/admin/create-company` — 회사 생성 트랜잭션에 `SIGNUP` 묶음 10000 + `token_lots_migrated_at` + 원장.
### 6-4. 관리자 웹훅 가드 `src/app/api/portone/webhook/route.ts`(198줄)
- 금액 대조 블록에서 이미 읽는 `pendingDoc`의 `type`을 변수로 올리고, 구독 연장 조건에 `&& pendingType !== 'ai_token_purchase'` — `payments` 기록은 그대로 쓰고(매출 집계) **구독 연장·processedPayments 쓰기만 건너뛴다**. 증분 ≤ 2줄(200 이하). 넘으면 대조 블록을 `pendingCheck.ts`로 분리.
- 이유: 이 웹훅이 먼저 처리하면 토큰 구매가 **구독 1개월 연장**으로 둔갑하고 `processedPayments`가 먼저 생겨 MY-DB 웹훅이 토큰을 **안 넣는다**(REVIEW R2).
### 6-5. 토큰 환불 처리 `GET·POST /api/admin/token-refunds` (신규) + `src/lib/tokens/tokenRefund.ts`
- GET: `TokenRefundRequests where status in ['REQUESTED','PG_REQUESTED']`(단일 필드 `in`) + 회사명.
- POST `{ action:'APPROVE'|'REJECT', request_id, reason? }`, 레이트리밋 기존 `admin_refund_` 패턴.
  - APPROVE: 요청 `REQUESTED` → `PG_REQUESTED`로 바꾸고(트랜잭션) → `getPaymentInfoV2(payment_id)`로 `cancellations` 중 `reason`에 `TOKEN_REFUND:{request_id}`가 있으면 이미 취소된 것으로 간주 → 없으면 `cancelPaymentV2(payment_id, 'TOKEN_REFUND:{request_id}', { amount: quote_won, currentCancellableAmount: 조회한 취소가능액 })` → 트랜잭션: 요청 COMPLETED, 묶음 `REFUNDED`(`refunded_tokens = remaining`, `remaining = 0`, `refund_won`), 원장 `REFUND_PAID`(amount 0 — 동결 때 이미 잔액에서 빠짐, allocations에 수량 기록). `PG_REQUESTED` 상태로 다시 오면 같은 조회부터(재시도 복구).
  - 조회한 취소가능액 < `quote_won` → 502 `CANCELLABLE_MISMATCH`, 요청은 `PG_REQUESTED` 유지(사람이 확인).
  - REJECT: `REQUESTED`만. 요청 REJECTED, 묶음 ACTIVE 복귀, 잔액 재계산, 원장 `REFUND_CANCEL`.
  - 감사로그 `TOKEN_REFUND_APPROVE`/`TOKEN_REFUND_REJECT`.
- `src/lib/portone.ts` `cancelPaymentV2(paymentId, reason, opts?: { amount?: number; currentCancellableAmount?: number })` — 옵션 없으면 지금과 같은 본문(기존 모듈 환불 무영향).
### 6-6. 발행잔액 `GET /api/admin/token-liability` (신규) → `AdminMetrics/token_liability` 읽고 `{ ...snapshot, threshold_won: TOKEN_LIABILITY_ALERT_WON, over: won ≥ threshold, stale: computed_at가 36시간 넘음 }`. `over`이고 그날(KST) 첫 조회면 감사로그 `TOKEN_LIABILITY_THRESHOLD`(같은 날 중복 방지는 스냅샷 문서의 `alerted_on` 필드).

## 7. 크론 `token-lots` (MY-DB `src/services/tokens/tokenExpiry.ts`)
1. `db.collectionGroup('TokenLots').select('status','kind','remaining','granted','paid_won','expires_at','notice_sent_at').get()` — 조건 없는 전체 읽기(인덱스 불필요). `ponytail:` 묶음이 수만 개를 넘으면 두 저장소 인덱스 파일에 `TokenLots.expires_at` 컬렉션그룹 예외를 추가하고 범위 조회로.
2. 회사별로 묶어 (a) `ACTIVE`이고 `expires_at ≤ now`인 묶음, (b) `ACTIVE`이고 `now < expires_at ≤ now+30일`이고 `notice_sent_at` 없는 묶음이 있는 회사만 트랜잭션:
   - 회사 → ACTIVE 묶음 다시 읽기. `token_contract_mode === 'INVOICED'`면 건너뜀.
   - (a) `status:'EXPIRED'`, `expired_tokens = remaining`, `remaining:0`, 원장 `EXPIRE`(−합, allocations). 잔액 재계산.
   - (b) `notice_sent_at` 설정 + `sendNotification(cc, { type:'WARNING', title:'[AI 토큰] 만료 예정', message:'YYYY-MM-DD에 유료 N·보너스 M 토큰이 만료됩니다. 유료 토큰은 만료 전 환불을 요청할 수 있습니다.', link:'/settings?tab=ai' }, t)` — 회사당 1건(여러 묶음 합산).
3. 발행잔액 = 스캔 결과 중 `kind==='PAID'`·상태 ∈ {ACTIVE, REFUND_PENDING}·이번에 만료 안 된 묶음의 `floor(remaining × paid_won / granted)` 합(`paid_won` null 제외) → `AdminMetrics/token_liability` set.
4. 응답 `{ expired_lots, expired_tokens, notices, companies_failed, liability_won }`. 회사 하나 실패가 전체를 멈추지 않는다(기존 청소 크론처럼 회사별 try).
- 시각: 크론 09:00 KST. 만료 "당일"은 `expires_at` 23:59:59 KST 기준이라 **다음 날 09:00**에 소멸(§2-2 ponytail).

## 8. 규칙 (두 저장소 `firestore.rules` 동시·동일 수정)
`match /Companies/{companyCode} {` 블록 안, `match /Settings/{settingId}` 바로 아래에:
```
      match /CoinTransactions/{txId} {
        allow read: if isAuthenticated() && belongsToCompany(companyCode) && getPermissionLevel() >= 7;
      }
```
- 쓰기는 상위 `Companies/{cc}/{document=**}` `allow write: if false`가 막는다(`:5-8`).
- `TokenLots`·`TokenRefundRequests`·`AdminMetrics`는 규칙을 **추가하지 않는다**(서버 전용, 매치 없음 = 거부).
- 권한 7 = `Budgets`와 같은 기준(부장·master·대표). 직원 사용 내역까지 보여 주려면 조건을 `belongsToCompany`만으로(REVIEW §1-2).

## 9. 테스트 목록 (vitest, Firestore 목 — 트랜잭션 목은 **쓰기 뒤 get이면 실패**)
1. `tokenPolicy.test`(MY-DB): 정렬(BONUS 먼저·만료순·null 뒤·동률 id), 부족 시 예외·부분 없음, 반환(ACTIVE/DEPLETED 복귀·granted 상한, EXPIRED/REFUNDED/REFUND_PENDING → RESTORE 합산), 견적 표(S5 수치, 7일 경계 23:59:59.999 / 00:00, 1토큰 사용 → PARTIAL, 보너스·결제 없음·만료·환불대기 거부, BigInt 큰 수 `9,000,000토큰 × 100,000,000원`), 만료 계산(2024-02-29 +60개월, UTC 15:00 = KST 다음 날).
2. `tokenLedger.test`: 묶음 모드 차감(S1), 잔액 = Σ ACTIVE 절댓값, DEPLETED 전환, 레거시 모드(필드 없음 10 → 9990, 음수 잔액에서 부족 예외), 원장 필드(allocations·balance_after·legacy), `usage` 있으면 사용량 로그 1건, 쓰기 뒤 get 0회.
3. `tokenLedger.restore.test`: S2 전 경우, 원 원장 FAILED면 쓰기 0회, 레거시 원장 + 이관 회사 → RESTORE, `writeGrant` 레거시 회사 → 묶음 0·잔액+.
4. `ocrTokenLock.test`: 획득→완료, 획득→실패 반환(원래 묶음), 키 이미 COMPLETED면 반환 0회, 청소 경로 `REFUNDED`, `ledger_id` 없는 옛 키 → 10 레거시 반환, 명함 레이트리밋(10초) 예외·쓰기 0회, 읽기가 전부 쓰기보다 먼저.
5. `tokenConsumers.test`: C7·C8·C9·C11 각 1~2건(부족 402·쓰기 0회, 성공 원장 유형, C11이 `ai_coins`를 안 읽음, C9 차감 실패해도 200).
6. 기존 테스트 갱신: `ocr-submit/route.test.ts`, `journal/extend/route.test.ts`, `ai/advanced/route.test.ts`(189줄 — 늘리지 말고 목 교체만, 넘치면 새 파일), `paymentProcessor.test.ts`(S4, 레거시 회사 구매), `minutely-dispatcher/route.test.ts`(새 크론 호출 목).
7. `tokenRefundRequest.test`: 대표 아님 403·쓰기 0회, INVOICED 409, 보너스 400, 요청 → 동결·잔액 감소·원장, 같은 키 재요청 → 같은 응답·쓰기 0회, 취소 → 복귀, `PG_REQUESTED`에서 취소 409, 반려 뒤 재요청 → history 1건.
8. `tokenExpiry.test`: S7 전부, 회사 하나 예외여도 나머지 처리, 발행잔액 합(환불대기 포함·보너스 제외·`paid_won` null 제외).
9. COBIL-admin `tokenLots.test`(견적 표 = MY-DB와 같은 행), `tokenActions.test`(S8, CONTRACT는 INVOICED만, superAdmin 아님 403, 레거시 회사 지급 → 잔액만), `tokenRefund.test`(S6, 재시도 시 PG 0회 추가, 취소가능액 부족 502·상태 유지, 반려), `create-company/route.test.ts`(SIGNUP 묶음), `tokenPurchaseGuard.test`(웹훅: pending type 토큰 → payments 기록 O·구독 연장 X·processedPayments X).

## 10. 구현 배치 (각 verify = 해당 저장소 `npm run harness` 전체)
경로는 2026-09-26 `ls`로 확인. **(신규)**·**(삭제)** 표시 외에는 기존 파일. 배포 묶음은 FLOW §8.

**T1 — MY-DB 공용 코어 (호출자 없음, 동작 변화 0, 6파일)**
1. `src/lib/tokens/tokenPolicy.ts` (신규) · 2. `src/lib/tokens/tokenPolicy.test.ts` (신규)
3. `src/services/tokens/tokenLedger.ts` (신규 — 200줄 넘으면 `tokenRestore.ts`로 반환부 분리, 7파일)
4. `src/services/tokens/tokenLedger.test.ts` (신규) · 5. `src/services/tokens/tokenLedger.restore.test.ts` (신규)
6. `src/services/tokens/tokenTestFirestore.ts` (신규: 순서 기록 트랜잭션 목 — 테스트 여럿이 공유)

**T2a — MY-DB OCR 계열 (9파일)**
1. `src/services/tokens/ocrTokenLock.ts` (신규) · 2. `src/services/tokens/ocrTokenLock.test.ts` (신규)
3. `src/app/api/crm/ocr/business-card/cardLockService.ts` (삭제) · 4. `src/app/api/crm/ocr/business-card/route.ts`
5. `src/app/api/finance/journal/ocr/journalOcrCoinService.ts` (삭제) · 6. `src/app/api/finance/journal/ocr/route.ts`
7. `src/app/api/finance/tax/ocr/ocrTransactions.ts` (삭제) · 8. `src/app/api/finance/tax/ocr/route.ts`
9. `src/app/api/cron/sweep-ocr-jobs/route.ts`

**T2b — MY-DB 고정 비용 소비처 (11파일)**
1. `src/app/api/finance/journal/ocr-submit/route.ts` (186 → 줄어야 정상) · 2. `…/ocr-submit/route.test.ts`
3. `src/app/api/finance/journal/extend/route.ts` · 4. `…/extend/route.test.ts`
5. `src/app/api/qms/attachments/extend/route.ts`
6. `src/app/api/hr/recruiting/route.ts` (191 → 차감부 30줄이 3줄로)
7. `src/app/api/summarize/route.ts`
8. `src/app/api/ai/advanced/route.ts` · 9. `src/app/api/ai/advanced/route.test.ts` (189 — 목 교체만)
10. `src/app/api/settings/audit-logs/subscribe/route.ts`
11. `src/services/tokens/tokenConsumers.test.ts` (신규)

**T3 — MY-DB 구매·가입·사용 내역·규칙 (12파일, 규칙은 두 저장소)**
1. `src/app/api/portone/webhook/paymentProcessor.ts` · 2. `…/paymentProcessor.test.ts` (172 — 넘치면 `paymentProcessor.tokens.test.ts` 신규)
3. `src/app/api/auth/register-master/route.ts` · 4. `src/app/api/companies/create-personal/route.ts`
5. `src/components/settings/AiCoinHistorySection.tsx`
6. `firestore.rules` (MY-DB) · 7. `C:/Users/cs376/안티그래비티/코빌원/COBIL-admin/firestore.rules` (§8과 **같은 줄** — rules-parity 게이트가 옆 저장소 파일과 비교하므로 한 배치에서 둘 다)
8. `src/services/tokens/signupLot.test.ts` (신규: 두 가입 경로 SIGNUP 묶음)
9. `src/locales/ko.json` · 10. `en.json` · 11. `ja.json` · 12. `zh.json` (원장 유형 라벨)
- COBIL-admin 하네스도 이 배치 뒤에 한 번 돌린다(rules-parity 양쪽).

**A1 — COBIL-admin 지급·계약 모드·가입·웹훅 가드 (12파일)**
1. `src/lib/tokens/tokenLots.ts` (신규) · 2. `src/lib/tokens/tokenLots.test.ts` (신규)
3. `src/lib/tokens/tokenAdminActions.ts` (신규) · 4. `src/app/api/admin/companies/[code]/tokenActions.test.ts` (신규)
5. `src/app/api/admin/companies/[code]/route.ts` (GRANT 본문 교체 + 새 action 분기, 로직은 3번으로)
6. `src/app/api/admin/create-company/route.ts` · 7. `src/app/api/admin/create-company/route.test.ts` (119)
8. `src/hooks/useCompanyTokenActions.ts` (신규: `handleGrantAiTokens`를 `useCompanies.ts`에서 옮기고 멱등키·사유·계약 지급, 계약 모드 토글)
9. `src/hooks/useCompanies.ts` (294 — 함수 **삭제만**, 줄 수 감소) · 10. `src/app/companies/page.tsx` (181 — 훅 교체 2~3줄)
11. `src/app/api/portone/webhook/route.ts` (198 — 증분 ≤2줄) · 12. `src/app/api/portone/webhook/tokenPurchaseGuard.test.ts` (신규)

**A1b — COBIL-admin 계약 모드 토글 화면 (1파일)**
1. `src/components/companies/CompanySubscriptionTab.tsx` (80 — "기업계약(세금계산서)" 토글 + 메모, 8번 훅 호출). 완료 조건: 화면 스크린샷 1장.

**M — 이관 스크립트 (운영, 저장소 밖 1파일)**
1. `C:/Users/cs376/안티그래비티/_tools/ops/token-lots-migrate.mjs` (신규) — §11.
- verify: `node token-lots-migrate.mjs --self-test`(배분 함수 assert) + dry-run 출력 표. **apply는 사장님 승인 후**.

**T4 — MY-DB 환불 요청·묶음 화면 (11파일)**
1. `src/validators/aiTokens.schema.ts` (신규)
2. `src/services/tokens/tokenRefundRequest.ts` (신규) · 3. `src/services/tokens/tokenRefundRequest.test.ts` (신규)
4. `src/app/api/ai/tokens/route.ts` (신규) · 5. `src/app/api/ai/tokens/refund-requests/route.ts` (신규)
6. `src/components/settings/AiTokenLotsSection.tsx` (신규 — 200줄 넘으면 W1-a 모달을 `AiTokenRefundModal.tsx`로, 12파일)
7. `src/app/[lang]/settings/components/SettingsPageContent.tsx` (156)
8. `src/locales/ko.json` · 9. `en.json` · 10. `ja.json` · 11. `zh.json`

**T5 — MY-DB 약관·구매 고지 (8파일)**
1. `src/components/legal/TermsContent.tsx` (103) · 2. `src/components/legal/RefundContent.tsx` (98)
3. `src/app/[lang]/billing/components/PackageBillingSummary.tsx` (25) · 4. `src/app/[lang]/settings/billing/components/ModuleSelectionAndTokenPurchase.tsx` (44)
5~8. `src/locales/ko.json` · `en.json` · `ja.json` · `zh.json`
- 문구 원문은 REVIEW §5. 화면 상단 시행일은 배포일로. **오픈 전 변호사 검토**(REVIEW §3).

**T6 — MY-DB 만료·알림·발행잔액 크론 (5파일)**
1. `src/services/tokens/tokenExpiry.ts` (신규) · 2. `src/services/tokens/tokenExpiry.test.ts` (신규)
3. `src/app/api/cron/token-lots/route.ts` (신규)
4. `src/app/api/cron/minutely-dispatcher/route.ts` (38) · 5. `src/app/api/cron/minutely-dispatcher/route.test.ts` (69)

**A2 — COBIL-admin 환불 처리·발행잔액 카드 (11파일)**
1. `src/lib/portone.ts` (72) · 2. `src/lib/tokens/tokenRefund.ts` (신규) · 3. `src/lib/tokens/tokenRefund.test.ts` (신규)
4. `src/app/api/admin/token-refunds/route.ts` (신규) · 5. `src/app/token-refunds/page.tsx` (신규) · 6. `src/components/tokens/TokenRefundTable.tsx` (신규)
7. `src/components/Sidebar.tsx` (168 — NavItem 1줄)
8. `src/app/api/admin/token-liability/route.ts` (신규) · 9. `src/components/dashboard/TokenLiabilityCard.tsx` (신규) · 10. `src/app/page.tsx` (53)
11. `src/app/api/admin/token-liability/route.test.ts` (신규: over·stale·그날 첫 감사로그 1회)

- 모든 배치: `firestore.indexes.json` 변경 없음. 규칙 변경은 T3 하나.
- 수정 금지 확인(각 배치 diff 0): `src/lib/ai/aiUsageLog.ts`, `prepare-token-purchase/**`, `webhook/route.ts`(MY-DB), COBIL-admin `api/admin/refund/**`.

## 11. 이관 스크립트 (`_tools/ops/token-lots-migrate.mjs`, account-chart-migrate 형식)
사용: `node token-lots-migrate.mjs <MY-DB 절대경로> [회사코드...|--all] [--apply] [--self-test]` — 기본 dry-run.
1. 대상: `--all`이면 `Companies` 전체 중 `token_lots_migrated_at` 없는 회사.
2. 회사별 읽기(백업 JSON에 전부): 회사 문서(토큰 필드), `processedPayments` 전체, 그중 `PendingPayments/{id}.type === 'ai_token_purchase'`인 것의 `tokenAmount`·`amount`·`created_at`, 하위 `CoinTransactions` PURCHASE, 최상위 `CoinTransactions where companyCode == cc`, `payments where payment_id in [...]`(취소 여부 표시용).
3. **유효 잔액** `effective`:
   - 필드 있음·≥0 → 그 값.
   - 필드 없음 → 10000(읽는 쪽 기본값 = 사장님 결정).
   - 음수 → `max(0, 10000 + 값)` — 필드 없는 회사에 `increment(-10)`이 먹어 생긴 값(§0 C1~C3·C9)이라 기본 10000에서 쓴 만큼으로 복원. 표에 `NEGATIVE_RESTORED` 표시.
4. **유료 묶음**: 구매 목록(취소된 결제 제외 — `payments.status`가 취소거나 PortOne 조회 불가면 `CHECK` 표시하고 유료로 만들지 않음). `paid_total = Σ 구매 토큰`, `paid_remaining = min(paid_total, effective)`를 **최근 구매부터** 채운다(옛 구매부터 쓰였다고 본다). 각 구매 → `PAY_{paymentId}`: `granted`=구매 토큰, `remaining`=배분, `paid_won`=결제액, `purchased_at`=구매 시각, `expires_at`=+60개월, `status` = remaining>0 ? ACTIVE : DEPLETED, `migration.note`.
5. **보너스 묶음** `MIGRATION`: `effective − paid_remaining`이 >0이면 1개, 이관일 +12개월.
6. 원장: 하위 `CoinTransactions`에 `MIGRATION` 1건(amount 0, allocations = 만든 묶음들, 메모에 raw·effective·규칙). 최상위 옛 기록은 `legacy_{id}`로 복사(`createdAt`→`created_at`, `companyCode` 제거, `migrated_from`).
7. 회사 문서: `ai_token_balance = effective`, `token_lots_migrated_at`.
8. **쓰기는 회사당 트랜잭션 1개**(안에서 회사 문서를 다시 읽고, 그 사이 잔액이 바뀌었으면 그 값으로 3~5단계를 다시 계산 — 서비스 운영 중에 돌려도 된다). 옛 기록 복사는 트랜잭션 밖 배치(멱등 ID).
9. dry-run 출력(회사별 한 줄 JSON): `{cc, raw, effective, reason: 'FIELD'|'MISSING_DEFAULT'|'NEGATIVE_RESTORED', purchases:[{id, tokens, won, at, cancelled?}], paid_lots:[{id, remaining}], bonus, flags:[...]}` + 전체 합계(회사 수, 유료 합 원, 보너스 합).
   - `flags`: `PURCHASE_ON_MISSING_FIELD`(구매가 있는데 잔액 ≤ 구매 합 — 필드 없던 회사가 첫 구매 때 `increment`로 기본 10000을 잃었을 가능성), `ADMIN_WEBHOOK_PROCESSED`(`processedPayments.source === 'admin_webhook'`인데 `PendingPayments.type`이 토큰 — 토큰 미지급·구독 연장 오인, REVIEW R2), `CANCELLED_PAYMENT`, `CHECK`. 앞의 둘은 REVIEW §3-2 사람 판단 항목 — apply는 `--include-flagged <cc>=<ADD_10000|ADD_PURCHASE>` 인자로만 반영하고 기본은 반영하지 않는다.
10. apply 뒤 재조회: 모든 대상 회사에서 `Σ ACTIVE remaining === ai_token_balance`, `token_lots_migrated_at` 존재, 원장 MIGRATION 1건. 하나라도 어긋나면 exit 3.
11. `--self-test`: 배분 함수 assert 6개(구매 없음 → 보너스만, 잔액 < 구매 → 최근 구매부터·보너스 0, 잔액 > 구매 → 전부 유료+나머지 보너스, 필드 없음 10000, 음수 −20 → 9980, 취소 결제 제외).
