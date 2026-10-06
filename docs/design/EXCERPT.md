# C5 발췌 — PAYMENTS_POLICY_DESIGN_20261006.md (클로드 발췌, 원본 읽지 마라)

### 1.1 데이터 필드 (신규·변경)

| 위치 | 필드 | 쓰는 곳 | 클라이언트 노출 | 비고 |
|---|---|---|---|---|
| `Companies/{cc}` | `billing.auto_pay`(bool), `billing.status`('ACTIVE'·'PAST_DUE'·'ENDED'), `billing.end_reason`('CANCELLED'·'PAYMENT_FAILED'·'NO_PRICE_CONSENT'·'REFUNDED'·'KEY_INVALID'), `billing.next_charge_on`('YYYY-MM-DD' KST, 자동결제 아닐 땐 삭제), `billing.locked_amount`(동의한 월 금액, 크레딧 차감 전), `billing.card_label`, `billing.consent_version`·`consent_at`·`consent_uid`, `billing.period_key`, `billing.attempt`, `billing.last_attempt_on`, `billing.inflight_payment_id`, `billing.last_failure{code,at}`, `billing.pre_notice_for` | C4a·C5·C3·C6 | 구성원 읽기 가능(규칙 401-403) — **비밀 없음** | 갱신 크론 조회 `where('billing.auto_pay','==',true)` 는 단일 필드 자동 인덱스 |
| `Companies/{cc}` | `buyer_profile{ type:'BUSINESS', brn, confirmed_at, confirmed_by }` | C2a | 읽기 가능 | 사업자 구매 확인(체크섬 검증) |
| `Companies/{cc}/Private/billing` | `billing_key`, `status`('ACTIVE'·'REPLACED'·'DELETED'), `customer_id`(PG 요청에 쓴 uid), `issued_at`, `registered_by` | C4a | **클라이언트 읽기 불가**(회사 하위 경로에 읽기 규칙 없음 = 기본 거부) | 내보내기는 이미 `Private` 컬렉션·`billing_key` 필드를 제외(`src/lib/backup/exportCompanyData.ts:3,6,25`) |
| `Companies/{cc}/BillingUsage/last` | `modules.{m}{at,path,uid,kind}`, `last_write{at,module,path,uid}`, `last_download{at,path,uid}` | C1 | 읽기 불가 | "미사용" 판정 근거. 중첩 객체 `set(..., {merge:true})` — **점(.) 키 금지** |
| `Companies/{cc}/PriceNotices/{YYYY-MM-DD}` | `target_charge_on`, `sent_on`, `from_amount`, `to_amount`, `status`('PENDING'·'CONSENTED'·'DECLINED'·'APPLIED'), `consent{at,uid,ip,ua,version}`, `text_version` | C5 | 읽기 불가(API 로 조회) | 문서 ID = 그 인상이 적용될 결제일 → 결제일당 1건 멱등 |
| `PendingPayments/{id}` (기존) | 추가: `buyer_type`, `buyer_brn`, `charge_kind`, `isRenewal`, `period_key`, `attempt`, `monthly_amount`, `credits_applied`, `next_charge_lead_days`, `price_notice_target`, `billing_consent{at,uid,ip,ua,version,amount,next_charge_on}`, `pg_requested_at` | C2a·C4a·C5 | 기존과 같음 | 갱신도 이 문서를 만든다 → 웹훅 검증·관리자 "환불 필요 목록"이 그대로 동작 |
| `payments/{id}` (기존) | 추가: `paid_at`, `charge_kind`('INITIAL'·'SAME_CONFIG'·'MID_TERM'·'RENEWAL'), `period_start`, `previous_end_date`, `new_end_date`, `added_modules`, `seat_changes{m:{from,to}}`, `credits_applied`, `buyer_type`, 갱신에도 `purchased_modules` | C1·C2a | 지금은 master 만 직접 읽음 → 이후 API(`GET /api/billing/payments`)로 | 환불 시 무엇을 되돌릴지 이 필드로 결정 |
| `SubscriptionRefundRequests/{paymentId}` (신규, 최상위) | `company_code`, `payment_id`, `amount`, `credits_applied`, `paid_at`, `window_ends_at`, `buyer_type`, `rule`('UNUSED_7D'·'CONSUMER_WITHDRAWAL_7D'), `evidence`, `charge_kind`, `status`('REQUESTED'·'PG_REQUESTED'·'COMPLETED'·'REJECTED'·'CANCELLED'), `requested_by`, `requested_at`, `due_at`, `idempotency_key`, `pg_attempt_id`, `pg_attempt_at`, `history`(최대 5) | C2a(생성·취소), C3(승인·반려) | 읽기 불가(API) | `TokenRefundRequests` 와 같은 상태기계 |
| `SystemConfig/BillingPolicy` (신규) | `renewal_lead_days`, `renewal_max_attempts`, `pre_notice_days`, `sla_tiers[]` | C6(쓰기), C5(읽기) | — | 없으면 기본값(1.3절) |
| `SystemSettings/FeatureFlags` (기존) | 추가: `isAutoPayReady`(전역) | C6(토글), C4a·C4b·C5(읽기) | 공개 API 로 전달 | 꺼져 있으면 자동결제 화면·서버·크론 전부 정지(fail-closed) |
| `Incidents/{id}` + `Incidents/{id}/Compensations/{cc}` (신규) | 시작·종료 시각, 제외 사유, 부여 일수 / 회사별 부여 기록 | C6 | — | 사고×회사 1건 멱등 |

**규칙·인덱스 변경 0건으로 설계했다.** `rules-parity`·`indexes-parity` 게이트가 관리자앱 저장소와 바이트 비교하므로(MY-DB `scripts/harness/rules-parity.mjs`, `indexes-parity.mjs`), 새 쿼리는 모두 단일 필드(자동 인덱스) — `firestore.indexes.json` 의 `fieldOverrides` 3개 중 해당 컬렉션 제외 설정 없음을 확인. 개인 계정의 결제 내역은 규칙(`firestore.rules:906-911` master 만 읽기)을 바꾸지 않고 서버 API 로 준다(PG 원문 `portone_data` 도 클라이언트에서 감춰지는 부수 이득).


### 1.3 상수와 관리자 설정 (사장님 확인이 필요한 값은 초기값을 넣고 바꿀 수 있게)

| 항목 | 초기값 | 범위(검증) | 저장 위치 | 근거 |
|---|---|---|---|---|
| 자동결제 첫 시도 | 만료 **1일 전** KST 09:00 | 0~3일 | `SystemConfig/BillingPolicy.renewal_lead_days` | WEHAGO 서비스 종료 하루 전 자동결제(결정 문서 W3). 실패해도 만료 전 하루가 남는다 |
| 실패 재시도 | **총 3회**(만료 전날·당일·다음날, 1일 간격) | 1~5회 | `renewal_max_attempts` | 일일 크론 1회 구조에서 가능한 최소 간격. 업계 관행 수치는 미확인(추측) |
| 결제 전 사전 안내 | **7일 전** 인앱 알림 | 3~14일 | `pre_notice_days` | 약관 초안 제9조④ `[7일]`, 경쟁사 7~14일(결정 문서 S8·S19·S20) |
| 장애 무상기간 표 | 연속 **3h→1일, 12h→3일, 24h→7일** | 시간 1~72, 일 1~30, 오름차순 | `sla_tiers` | 약관 초안 제12조 표(자리표시), 이카운트 3h·1~7일(S2) |
| 소비자 철회 자동 승인 | 요청 후 **24시간** 지나도 미처리면 관리자앱 일일 크론이 승인 | 상수 | 코드 | 법정 3영업일(제18조②) 안쪽. 재량이 없는 환불이라 사람 대기 때문에 기한을 넘기지 않게 |
| 환불 창 | `kstEndOfDayAfter(from, {days:7})` (초일 불산입) | 상수 | 코드 | 제17조①, 토큰 환불과 같은 함수(`src/lib/tokens/tokenPolicy.ts:166`) |
| 가격 인상 고지 | 그 결제일 **30일 전** | 상수(법정, 설정 불가) | 코드 | 제13조⑥·시행령 제20조의2 |
| 크론 처리량 | 1회 25초·PG 호출 최대 10건 | 상수 | 코드 | 디스패처 `maxDuration = 60`(`src/app/api/cron/minutely-dispatcher/route.ts:12`)을 다른 작업과 나눠 씀. `ponytail:` 하루 10건 초과 시 별도 크론 항목으로 |

### 1.4 포트원 호출 — 확인한 것 / 못 한 것

| 호출 | 상태 | 근거 |
|---|---|---|
| 브라우저 `PortOne.requestIssueBillingKey({ storeId, channelKey, billingKeyMethod:'CARD', ... })` → `{ billingKey }` 또는 `{ code, message }` | **확인**(공식 가이드 `developers.portone.io/opi/ko/integration/start/v2/billing/issue`) | 레포 호출 0건 |
| `POST https://api.portone.io/payments/{paymentId}/billing-key` 본문 `{ billingKey, orderName, customer:{id}, amount:{total}, currency:'KRW' }`, 성공 판정 `response.ok` | **확인**(공식 가이드 `.../billing/payment`) | 레거시 `subscribe/route.ts:65-78` 과 같은 형태 |
| 빌링키 결제 오류 종류 `AlreadyPaidError`·`BillingKeyNotFoundError`·`BillingKeyAlreadyDeletedError`·`PgProviderError`… | **확인**(REST 레퍼런스 요약) | HTTP 상태·`type` 필드명은 **미확인** → 실결제 테스트 |
| `POST /payments/{id}/cancel` `{ reason, amount?, currentCancellableAmount? }` | 관리자앱이 이미 쓰는 형태(`COBIL-admin/src/lib/portone.ts:35-63`) | 실서버 호출 이력 없음(개통 전) → 실결제 테스트 |
| `GET /payments/{id}` | 기존 사용(`verify/route.ts:31-41`) | — |
| 실패한 paymentId 재사용 가능 여부 | **미확인**(문서에 없음) | → **의존하지 않음**: 시도마다 새 ID, 새 시도 전 이전 ID 를 조회해 정리 |
| 멱등 헤더 | 문서에 없음 | → paymentId 결정론 + 우리 쪽 상태기계 |
| 예약 결제 `POST /payments/{id}/schedule` | 레거시가 사용 | **쓰지 않음**(3절 대안 1) |
| `GET /billing-keys/{key}` 응답 필드 | 미확인 | 설계에서 제외(키만 등록하는 경로를 뺐다 — 2.4절) |
| 모바일에서 `requestIssueBillingKey` 리다이렉트 시 쿼리 파라미터 이름 | 미확인(추측: `billingKey`·`code`·`message`) | C4b 에서 실기기 확인 |

### 1.5 멱등·무결성 요약

| 동작 | 이중 실행 방지 | 부분 실패 복구 |
|---|---|---|
| 자동결제 첫 결제(C4a) | PortOne paymentId = `prepare-subscription` 이 만든 PendingPayments ID(재시도해도 같은 ID → PG 가 `AlreadyPaid`) + `pg_requested_at` 10분 리스 | `AlreadyPaid`/시간초과 → `GET` 으로 상태 확인 후 적용. 레거시 `subscribe` 는 호출마다 무작위 ID(`subscribe/route.ts:64`)라 재시도 = 이중과금 — 같은 결함으로 `upgrade` 는 이미 410(`upgrade/route.ts:1`) |
| 갱신 결제(C5) | ID = `renew_{sha256(cc) 앞 16자}_{기간키 YYYYMMDD}_{시도번호}`. 선점 트랜잭션에서 `PendingPayments` `create`(이미 있으면 실패) + `billing.inflight_payment_id` 세팅. 하루 1회 시도 | 다음 실행이 `inflight` 를 `GET` 으로 정리(PAID→적용 / FAILED·404→실패 처리) 후에만 새 시도. 결제 반영은 기존 `processedPayments/{id}` 로 1회(`applySubscriptionPayment.ts:46-47`) |
| 웹훅 vs 크론 경합 | 둘 다 `applyRenewalPayment` → `processedPayments` 로 1회. 기간·다음 결제일 정리도 그 안에서 → 누가 먼저든 결과 동일 | "실패로 표시한 시도가 나중에 PAID 로 웹훅" → 적용하지 않고 `PAID_AFTER_FAILED_REFUND_REQUIRED` 기록(관리자 환불 목록) |
| 고객 환불 요청(C2a) | 문서 ID = paymentId, REQUESTED·PG_REQUESTED 면 같은 응답 반환 | — |
| 환불 실행(C3) | 토큰 환불과 같은 리스(PG_REQUESTED + attempt id) + 취소 사유 태그 `SUB_REFUND:{요청ID}` 로 PG 에 이미 있는 취소 감지 + `currentCancellableAmount` | PG 성공·DB 실패 → 다음 승인 시 태그로 감지해 DB 만 마무리(`COBIL-admin/src/lib/tokens/tokenRefund.ts:18,69-80` 패턴) |
| 가격 동의(C5) | 결제일당 PriceNotices 1건, 상태기계 | — |
| 장애 보상(C6) | `Incidents/{id}/Compensations/{cc}` 존재 시 건너뜀(트랜잭션 안) | 재실행 안전 |

---


### 카드 7 A — 정기결제 증액·무료→유료 전환 30일 전 동의(전 고객 1벌)

**이미 구현**: 약관 초안 제9조⑤(TERMS_v2.md:188-191), 제8조②(체험 자동 전환 없음).

**빠진 부분**
- 관리자 가격 변경이 즉시 반영: `COBIL-admin/src/app/api/admin/pricing/route.ts:115-122`(`SystemConfig/Pricing` merge). 회사별 "동의한 금액"이 없고, 레거시 갱신 금액은 **현재 가격표**로 계산(`paymentResolver.ts:15-41,71-88`) → 예약 결제 금액과 어긋나면 돈은 빠지고 연장은 안 되는 `RENEWAL_AMOUNT_MISMATCH_REFUND_REQUIRED` 를 `payments` 에 기록(관리자 목록은 `PendingPayments` 만 봐서 안 보임 — `COBIL-admin/src/app/api/admin/payments/refund-required/route.ts:55-56`).
- 고지·동의 기록·화면 없음. **메일 발송 인프라 없음**(인앱 `src/services/notification-trigger.service.ts` 만).

**설계**
1. **자동결제 회사마다 `billing.locked_amount`(동의한 월 금액)** 를 둔다. 첫 결제(동의 화면에서 본 금액), 재개 동의, 인상 동의 때 갱신. 갱신 금액은 `현재 구성의 현재 가격`과 비교:
   - 현재 ≤ 동의 금액 → 현재 금액 청구(인하는 동의 불요), 동의 금액을 현재로.
   - 현재 > 동의 금액 → 그 결제일을 대상으로 한 고지가 **결제일 30일 전에** 나갔고 동의했으면 `min(현재, 고지한 to_amount)` 청구 / 고지는 나갔는데 동의가 없으면 **청구하지 않고 자동결제 종료**(`END_NO_CONSENT`, 이용은 만료일까지, 이후 직접 결제 가능 — 약관 초안 제9조⑤2) / 고지가 없거나 늦었으면 **종전 금액 청구**(인상은 다음 주기로 미룸).
2. **고지 시점 = 대상 결제일의 정확히 30일 전(KST 날짜)**. 일일 크론이 `today === next_charge_on − 30` 이고 `현재 > 동의 금액` 이면 `PriceNotices/{next_charge_on}` 생성 + 인앱 알림(변경 일시, 변경 전후 가격, 결제수단, 동의하지 않을 때의 효과·해지 방법 — 제13조⑥ 고지 항목). 그날을 놓치면(크론 실패, 2월처럼 주기가 30일보다 짧음) 그 주기는 종전 금액, 다음 주기 30일 전에 다시 고지.
3. **동의 = 고지일부터 결제 선점 전까지** `POST /api/billing/price-notices/{target}` `{decision:'AGREE'|'DECLINE', version}`. 거절은 즉시 자동결제 종료(이용은 만료일까지).
4. 관리자 가격 화면: 인상 저장 시 "자동결제 회사 N곳은 결제일 30일 전 고지·동의 뒤에만 적용, 미동의 시 정기결제 종료" 경고(`count()` 집계, C6). 신규 고객·수동 결제는 결제 화면에서 새 가격에 직접 동의하므로 지금처럼 즉시 반영.
5. 고객이 스스로 하는 기간 중 추가(업그레이드)는 결제 화면에서 다음 달 금액을 보여 주고 동의받는다 — 회사의 일방적 증액이 아니므로 제13조⑥ 절차 대상이 아니라고 봤다(**변호사 확인**).

**법 해석 쟁점(변호사 확인 필수)**: 시행령 제20조의2 "증액·전환되기 **전 30일**"을 ① "30일 전까지"(약관 초안 제9조⑤1 문구)로 읽을지 ② "직전 30일 안"(결정 문서 카드 7 표 문구 "30일 안에")으로 읽을지 문서끼리 다르다. 이 설계는 **정확히 30일 전에 고지하고 그날부터 결제 전까지 동의**를 받아, 고지는 ①을, 동의 시점은 ②를 만족한다. 동의를 "30일 전까지" 받는 것은 고객 행동에 달려 구현으로 보장할 수 없으므로 약관 문구 조정 권고(5절).

### 카드 10 B — 빌링키 자동결제

**이미 구현(레거시 — 재사용 불가)**
- `src/app/api/portone/subscribe/route.ts`(화면 호출 0건): 호출마다 무작위 paymentId(`:64`) → **재시도 = 이중과금**, PG 원문을 오류 메시지에 그대로 노출(`:93` `디버그: ${JSON.stringify(paymentData)}`), 구 플랜(`:58-61` COMPANY_5/10/15), 포트원 예약 결제(`:99-122`), **빌링키를 회사 문서에 저장**(`subscribeTransaction.ts:63-72` → 구성원 전원 읽기 `firestore.rules:401-403`).
- `resume/route.ts:84-122`: 구 가격표(`monthlyBasic`…)로 예약 재생성. `cancel/route.ts:43-73`: 예약 삭제.
- 웹훅: 갱신 처리 + 다음 달 예약(`webhook/route.ts:108-136`, `paymentProcessor.ts:94-129`), PendingPayments 없는 결제를 고객 ID 로 찾아 갱신으로 처리(`paymentResolver.ts:51-101`).
- `upgrade/route.ts` 는 이미 410, 계산·예약 보조 파일(`upgrade/calculate/**`, `pricing.ts`, `portone-service.ts`)은 남아 있음.

**빠진 부분**: 발급 화면(`requestIssueBillingKey` 호출 0건), 정기결제 동의(약관 초안 제9조③ 4항목) 화면·기록, 갱신 실행 주체, 실패 재시도·사전 안내, 기능 플래그, 정기결제 채널 키.

**설계**
1. **갱신은 포트원 예약 결제가 아니라 일일 크론이 빌링키 즉시 결제**로 한다(대안 비교 3절). 디스패처(`vercel.json` `0 0 * * *` = KST 09:00)에 가장 먼저 붙이고 예산 25초·최대 10건.
2. **첫 등록 = 결제와 동시**: 결제 화면에서 "매월 자동결제" 선택 → 동의 상자(결제 주기·다음 결제 예정일·금액 구성·결제수단·해지 방법과 효과) 체크 → `prepare-subscription`(기존, 금액은 서버 계산) → `requestIssueBillingKey`(정기결제 채널) → `POST /api/portone/billing-key/activate { paymentId, billingKey, consent }` → 서버가 **PendingPayments ID 를 그대로 paymentId 로** 빌링키 결제 → `GET` 검증(기존 `validateSubscriptionPayment`) → verify 와 같은 적용 함수(검증 경로에서 추출한 `applyVerifiedSubscription`) → 같은 트랜잭션에서 `Private/billing`·`Companies.billing` 저장.
   - 유효 중 수동 구독자도 "같은 구성 재결제 + 자동결제" 로 전환된다(만료일 뒤로 이어 붙음). **키만 등록하는 경로·카드 변경 경로는 만들지 않음** — 카드가 바뀌면 다음 결제 때 결제 화면에서 새 카드로 등록. `ponytail:` 수요가 생기면 `GET /billing-keys/{key}` 검증 후 등록만 하는 경로 추가.
   - `AlreadyPaid` 로 끝난 호출이 들고 온 키는 저장하지 않고 PG 에서 삭제 요청(실패 무시, 기록).
3. **해지**: `billing.auto_pay=false`, `status='ENDED'`, `end_reason='CANCELLED'`, `next_charge_on` 삭제, `auto_renew=false`. 포트원 예약 삭제 호출 제거. 키는 만료일까지 보관(재개용).
4. **재개**: 키 `ACTIVE` + 구독 `ACTIVE` + 만료 전이면 동의(현재 월 금액·다음 결제일 표시) 후 `auto_pay=true`, `locked_amount = 현재 월 금액`, `next_charge_on` 재계산. 키가 없으면 기존처럼 해지 예약 철회만.
5. **갱신 상태기계(C5)** — 대상: `billing.auto_pay == true` 인 회사, 하루 1회.
   1. `inflight_payment_id` 가 있으면 먼저 정리: `GET` → PAID 면 적용, FAILED·404 면 실패 처리(시도 소진), 그 외는 다음 날.
   2. 결제일 전: 사전 안내(7일 전, `pre_notice_for` 로 1회), 가격 고지(30일 전 정확히).
   3. 결제일 도래(`next_charge_on ≤ today`, 오늘 시도 안 함, 시도 < 최대): 금액 결정(카드 7) → 크레딧 차감(`min(크레딧, 금액)`, 0원이면 PG 없이 크레딧 갱신) → **선점 트랜잭션**(회사 재확인 + `PendingPayments` `create` + `inflight`·`attempt`·`period_key`·`last_attempt_on`) → 키 읽기 → 빌링키 결제.
   4. 결과: 성공·`AlreadyPaid` → `GET` 검증 후 적용 / 카드 거절 → `PAST_DUE` + 알림(내일 재시도), 마지막이면 `ENDED`·`PAYMENT_FAILED`·`auto_pay=false` + 알림 / 키 없음·삭제됨 → `ENDED`·`KEY_INVALID` / 시간초과·5xx → `inflight` 유지(다음 날 정리).
   5. 적용(`applyRenewalPayment`, C1 에서 추출 → C5 에서 확장): 만료일 = `computeRenewalEndDate(현재 만료, now, 1)`(**호출자 값 무시** — 지금 웹훅은 갱신에도 `now+1개월`을 넘겨 하루를 잃는다 `webhook/route.ts:108-109`), `next_charge_on = KST(새 만료 − lead)`, `locked_amount`, `attempt=0`, `inflight=null`, `status='ACTIVE'`, 크레딧 차감, PendingPayments `SUCCESS`, 사용한 PriceNotice `APPLIED`, 결제 기록(`charge_kind:'RENEWAL'`·`purchased_modules`·`period_start`·`previous/new_end_date`·`buyer_type`).
6. **웹훅 정리(C4a)**: 다음 달 예약 생성 제거, PendingPayments 없는 PAID 는 갱신으로 처리하지 않고 `PendingPayments/{id}` 에 `UNMATCHED_PAID_REVIEW_REQUIRED` 기록(관리자 환불 목록에 뜸). C5 에서 "FAILED 로 둔 시도가 PAID" 가드 추가.
7. **기능 플래그**: `SystemSettings/FeatureFlags.isAutoPayReady`(기존 플래그 구조 `src/app/api/public/feature-flags/route.ts`, `src/contexts/FeatureFlagContext.tsx`) + 환경변수 `NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY` 둘 다 있을 때만 화면 노출. 서버 경로·크론도 플래그를 읽어 꺼져 있으면 정지(긴급 정지 스위치 겸용). PG 정기결제 계약 전에도 배포 가능.
8. **알림 수신자**: `NotificationTriggerService.sendNotification` 은 수신자를 안 주면 master·admin 에게만 보낸다(`notification-trigger.service.ts:28-38`) → 개인 계정이 빠지므로 **항상 `recipients:[소유자 uid]` 명시**.


## 7. 계약 분할 (9개, 각 약 20~30분)

공통 규칙(모든 계약에 그대로 붙일 것): 재해석 금지 · push·커밋 금지(클로드가 커밋) · 규칙·인덱스 배포 금지 · **실제 PortOne 호출 금지(목만)** · `npm install` 금지(정션) · 포그라운드만 · BOM 없이 · owns 밖 수정 금지 · **모든 파일 200줄 이하**(넘으면 새 파일로 분리) · 새 테스트는 **새 파일**에, 기존 단언 삭제·약화 금지(새 필드가 생겨 깨지는 정확 일치 단언은 그 필드를 **추가**만) · `typeof runTransaction`·`create` 존재 검사 같은 SDK 대체 경로 금지 · 트랜잭션은 모든 get 을 첫 쓰기 전에 · 클라이언트 오류 응답에 PG·Firestore 원문 금지(`error-leak` 게이트) · 날짜는 `src/lib/kst.ts` 헬퍼만(`kst-guard`) · 거절 경로 테스트는 **쓰기 0회·PG 호출 0회** 단언 · 트랜잭션 테스트는 엄격 tx 목(MY-DB `src/lib/billing/testing/strictTx.ts`, 관리자앱은 C3 에서 복사본 생성) · `set()` 데이터에 **점(.) 들어간 키·undefined 값 없음** 단언 헬퍼를 새 테스트 파일 안에 정의 · 시작 전 "파일 편집 + CLI 만으로 가능한가 yes/no" 한 줄 · `verify: npm run harness`(클로드가 직접 실행), agy 는 owns 안 vitest 파일만 포그라운드 실행.

### C5 PAY-RENEWAL (MY-DB) — 갱신 크론·사전 안내·실패 재시도·가격 인상 고지/동의 · risk: high
- **의존**: C4a·C4b 커밋 후.
- **owns(기존)**: `src/app/api/cron/minutely-dispatcher/route.ts`, `src/app/api/cron/minutely-dispatcher/route.test.ts`, `src/lib/billing/applyRenewalPayment.ts`, `src/lib/billing/applyRenewalPayment.test.ts`, `src/app/api/portone/webhook/paymentResolver.ts`, `src/components/settings/SubscriptionSection.tsx`, `src/locales/ko.json`, `src/locales/en.json`, `src/locales/ja.json`, `src/locales/zh.json`
- **owns(신규)**: `src/lib/billing/billingPolicy.ts`(+test), `src/lib/billing/renewalPlan.ts`(+test), `src/services/billing/renewalCharge.ts`(+test), `src/services/billing/billingDaily.ts`(+test), `src/app/api/billing/price-notices/route.ts`(+`route.test.ts`), `src/app/api/billing/price-notices/[target]/route.ts`(+`route.test.ts`), `src/components/billing/PriceChangeBanner.tsx`, `src/app/api/portone/webhook/paymentResolver.failed.test.ts`, `src/lib/billing/applyRenewalPayment.billing.test.ts`, `REPORT_RENEWAL.md`
- **작업**
  1. `billingPolicy.ts`: 1.3절 기본값·범위 클램프(`SystemConfig/BillingPolicy` 값이 이상하면 기본값), 법정 상수 `PRICE_NOTICE_DAYS=30`·`REFUND_WINDOW_DAYS=7`.
  2. `renewalPlan.ts`(순수): `planRenewalCharge({locked, current, notice, chargeOn})`(카드 7 설계 1번), `shouldSendPriceNotice`(오늘 = 결제일−30 정확히, 해당 문서 없음, 현재 > 동의), `shouldSendPreNotice`, `renewalPaymentId(cc, periodKey, attempt)`(`[A-Za-z0-9_]`, 64자 이하), `nextChargeOn(end, lead)`.
  3. `renewalCharge.ts`: 정리(inflight) → 선점 트랜잭션 → `payWithBillingKey`(C4a) → 결과 처리(2장 카드 10 설계 5번). 크레딧만으로 되는 갱신은 PG 없이 `pay_method:'SERVICE_CREDITS'` 기록.
  4. `applyRenewalPayment.ts` 확장: `pendingData.charge_kind==='RENEWAL'` 이면 (쓰기 전에) pending·PriceNotice 를 읽고, 결제일·동의 금액·시도·inflight·상태 정리, 크레딧 차감(`max(0, 현재 − credits_applied)`), pending `SUCCESS`, 노티스 `APPLIED`.
  5. `billingDaily.ts`: 플래그 꺼짐이면 즉시 종료(쓰기·PG 0). `where('billing.auto_pay','==',true)` 대상, `next_charge_on` 오름차순, 25초·10건 예산. 순서: 정리 → 결제 → 사전 안내·가격 고지(결제 반영 뒤의 `next_charge_on` 기준). 알림은 항상 `recipients:[소유자 uid]`.
  6. 디스패처 맨 앞에 KST 09시 이후 1회 실행(try/catch, 다른 작업 무영향).
  7. 가격 동의 API: `GET` 목록, `POST /{target}` `{decision, version}` — 소유자만, 노티스 PENDING·오늘 ∈ [sent_on, target) 이 아니면 409·쓰기 0, AGREE → CONSENTED(시각·uid·IP·UA·버전), DECLINE → DECLINED + `auto_pay=false`·`end_reason='NO_PRICE_CONSENT'`.
  8. `PriceChangeBanner`(구독 섹션): 대기 중 고지 표시 + 동의/거절.
  9. `paymentResolver.ts`: pending `status==='FAILED'` 인데 PAID 면 적용하지 않고 `PAID_AFTER_FAILED_REFUND_REQUIRED` 로 갱신 후 200.
- **테스트 변형 입력**: 계획 — 같음·인하·인상+동의·인상+미동의(END)·인상+고지 없음·늦은 고지(종전)·동의액 < 현재(동의액 청구) / 고지 — 정확히 30일 전만, 2월 주기 미룸 / ID 결정론·길이 / 선점 — inflight 있으면 0쓰기, `create` 충돌 중단, 하루 1회 / PG 성공 → 만료 +1개월·다음 결제일·동의 금액·크레딧·pending SUCCESS / ALREADY_PAID → 조회 후 적용 / 거절 → PAST_DUE·알림, 마지막 → ENDED·auto_pay false / 키 무효 → KEY_INVALID / 시간초과 → inflight 유지·다른 쓰기 0 / 정리 404 → FAILED / 웹훅 먼저 → 크론 적용 0회·상태 1회 정리 / 크레딧 전액 → PG 0 / 플래그 꺼짐 → PG 0·쓰기 0 / 예산 초과 → 새 결제 시작 0 / 동의 창 밖 409·쓰기 0 / 남의 회사 403 / FAILED 후 PAID → 적용 0·review 기록 / 엄격 tx.

