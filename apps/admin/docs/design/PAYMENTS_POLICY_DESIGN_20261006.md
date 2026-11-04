# 코빌원 결제·정책 7건 구현 설계 — 카드 5·6·7·10·11·15·17 (2026-10-06)

> **판정 기준(사장님 취지)**: 고객 0명 단계에서 비용·구현을 선투자하지 않되, 법이 요구하는 것과 고객이 "속았다"고 느낄 지점은 막는다.
> **이 문서가 쓰이는 곳**: 아래 7절의 계약 9개(PLAN.md)의 원천. 결정 원문은 금고 `1. Projects/COBIL/01_COBIL-ONE/사장님_결정대기_코빌원_2026-10-06.md` 의 2차 답변 절.
> **기준 코드**: MY-DB `main` `0201b41e`(작성 중 다른 세션이 `/api/export` 모듈 게이트를 커밋 — 1.2절 (b)가 이것을 씀), COBIL-admin `main` `50aa786` (읽기만, 수정 0).
> **법령(이번 MCP 원문 조회)**: 전자상거래법(MST 282793) 제13조·제17조·제18조, 같은 법 시행령(MST 288143) 제20조의2·제21조의2·제24조, 부가가치세법 시행령(MST 283641) 제70조.
> **포트원**: 두 앱 모두 SDK 미설치(서버는 REST 직접 호출, 브라우저는 CDN `https://cdn.portone.io/v2/browser-sdk.js` — `src/app/layout.tsx:118`). 공식 문서로 확인한 것과 못 한 것을 1.4절에 나눴다. **확인 못 한 것에 의존하지 않도록 설계했다.**

---

## 0. 한눈에

| 카드 | 결정 | 이미 있음 | 빠진 것 (핵심) | 계약 |
|---|---|---|---|---|
| 5 B | 개인 허용 + 7일 청약철회 | 개인 계정(체험) 생성 | 개인은 결제 자체가 막힘(역할 검사 4곳), 사업자/소비자 구분 근거 0, 철회 경로 0, 결제 화면이 "사용 이력 있으면 환불 불가"(소비자에게 위법 소지), 계약내용 서면 없음 | C1·C2a·C2b·C3 |
| 6 A | 당월 미환불 + 7일 미사용 전액 환불 | 해지 예약, 관리자 수동 PG 취소+모듈 회수, 토큰 7일 환불 패턴(요청→승인) | **사용 이력 기록이 없어 "미사용" 판정 불가**, 고객 환불 요청 경로, 갱신·기간중 결제의 회수 대상 불명, 관리자 회수 목록에 qms 누락 | C1·C2a·C2b·C3 |
| 7 A | 증액·무료→유료 전환 30일 전 동의(전 고객) | 약관 초안, 체험 자동 유료전환 없음 | 가격 변경이 즉시 반영되고 회사별 "동의한 금액"이 없음, 고지·동의 기록·화면, 메일 수단 없음 | C4a·C5·C6 |
| 10 B | 빌링키 자동결제 | 레거시 빌링키 결제·예약(화면 호출 0건) | 발급 화면, 정기결제 동의, 갱신 실행·재시도·사전 안내, 기능 플래그, 정기결제 PG 채널. 레거시는 이중과금 결함·빌링키 노출이라 **재사용 불가, 삭제** | C4a·C4b·C5·C6 |
| 11 A | 장애 시간 기준 무상기간 | 수동 기간 연장(uid 단위·비트랜잭션), SLA 크레딧 | 장애 기록, 시간→일수 표, 일괄 부여·멱등, 알림 | C6 |
| 15 A | 외부 발급 안내 + 작성일 3종 | 환입일 입력·검증, 반품 화면 1호 정적 문구 | 2호·3호, 계산값 표시·복사, 세금계산서 목록 진입점, 과세유형 전환 분기 | C7 |
| 17 A | 고정 단가 + 할인율 등록 시점 환산 | **거의 다 있음** | 끝전 규칙 불일치(반올림↔공용 절사), 환산 근거 기록, 리베이트 구분 문구 | C7 |

**작업 없음으로 판정한 것**: ① 카드 7의 "무료→유료 전환" — 체험은 자동 전환되지 않고(약관 제8조②) 고객이 결제 화면에서 직접 결제해야 유료가 시작되므로, 그 결제 동의가 곧 전환 동의다(동의 문구에 전환 일시·가격·결제방법·해지 방법만 넣으면 됨 → C2b/C4b 문구에 포함). ② 카드 11의 "법정 해제권 배제 안 함" — 약관 초안 제12조④⑤에 이미 있음, 코드 작업 없음. ③ 카드 15의 "우리 구독 환불의 수정세금계산서" — 구독은 전부 카드 결제(매출전표가 증빙)이고 구독 결제 경로(MY-DB `src/app/api/portone/**`·`src/lib/billing/**`·`src/app/api/billing/**`, 관리자앱 결제 API)에 세금계산서 발급 코드가 없으므로(이번 grep) 수정 발급 대상이 없다. 계좌이체·세금계산서 청구를 도입하면 C7 계산기를 그대로 쓴다(**세무사 확인 항목**). ④ 카드 17의 고정 단가 저장·이력·할인 환산 버튼 — 구현됨.

---

## 1. 공통 설계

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

### 1.2 "미사용" 판정 기준 (카드 6 — 이번 설계의 핵심 난제)

**정의(제안)** — 그 결제가 산 이용 기간의 시작 시각(`from`) 이후, 그 회사 계정으로 다음 세 가지가 **모두 0건**이면 미사용.

| 근거 | 기록 위치 | 기록 방법 | 비고 |
|---|---|---|---|
| (a) 유료 모듈 데이터 쓰기 요청 | `Companies/{cc}/BillingUsage/last.modules.{m}` / `last_write` | `verifyUser` → `checkApiModuleAccess` 가 **통과시킨** 요청 중 메서드가 POST·PUT·PATCH·DELETE 인 것. 모듈 = 경로의 모듈 목록 중 회사가 켜 둔 것이자 그 사용자에게 배정된 첫 모듈 | 업무 쓰기 라우트 135개 중 127개(94%)가 `verifyUser` 경유(측정: 이번 세션). 이미 유지되는 경로→모듈 표(`src/lib/subscription/apiModuleGate.ts` `API_ROUTE_MODULES`)를 재사용 — 새 허용목록을 만들지 않는다 |
| (b) 내려받기 | `last_download` (+ 내보내기는 `modules.{m}` 에도) | ① `/api/export/` 경로(EXPORT1, `496d0ba4`) 통과 요청 ② `recordClientEvent` 의 `kind:'DOWNLOAD'`(ALOG-C 7곳, `src/lib/audit/accessLog.ts:128`) | 약관 초안 ③2호의 "내려받은 기록" |
| (c) AI 호출 | 새 기록 없음 — 기존 원장 조회 | `Companies/{cc}/CoinTransactions` 에서 `created_at > from` 인 `type:'USAGE'` 1건 이상 | `writeConsume` 이 남기는 기존 증거(`src/services/tokens/tokenLedger.ts:40`). 단일 필드 범위 조회·최대 100건 |

- **`from` = max(결제 시각, 이용 기간 시작)**. 갱신·만료 전 같은 구성 재결제는 새 기간이 기존 만료 뒤에 시작하므로 그 시작부터 센다. 그렇지 않으면 **자동결제를 만료 하루 전에 했을 때, 아직 옛 기간에 쓴 기록이 "새 결제 후 사용"으로 잡혀 환불이 부당하게 막힌다.**
- **기간 중 추가 결제(MID_TERM)** 는 (a)만, 그것도 이번에 **추가된 모듈**(`added_modules`)과 좌석이 늘어난 모듈(`seat_changes`)만 본다. 다운로드·AI 는 어느 결제 몫인지 가를 수 없어 제외.
- **로그인·조회는 사용으로 보지 않는다.** (약관 초안 제10조③1호 "로그인 기록"은 삭제 권고 — 5절. 이유: 앱에서 환불을 신청하려면 로그인해야 하므로 신청 자체가 "사용"이 되고, 반대로 결제한 세션을 계속 쓰면 로그인 기록이 생기지 않아 실컷 써도 "미사용"이 된다.)
- **스탬프 비용 상한**: 서버 인스턴스 메모리에 `(회사, 종류, 모듈)`별 마지막 기록 시각을 두고 10분 안 재기록은 건너뛴다. 회사가 `subscriptionStatus === 'ACTIVE'`(유료)일 때만 기록(체험 중 쓰기 비용 0). `ponytail:` 상한 = 10분 이내 쓰기 누락 가능(환불 쪽으로 틀림 = 고객 유리), 무료 쓰기 한도 압박 시 30분으로.
- **틀리는 방향을 고객 쪽으로**: 기록 누락은 "미사용"으로 판정되어 환불된다(매출 손해, 법적 위험 0). 반대로 조회성 POST(보고서 계산 등)가 "사용"으로 잡히는 오판은 **관리자 승인 화면에 근거(모듈·KST 시각)를 보여 줘 사람이 뒤집을 수 있게** 했다(C3). 사용 사실의 증명 책임은 회사에 있으므로(제17조⑤, 약관 초안 제10조④) 근거 없는 거절을 시스템이 확정하지 않는다.
- **판정 시각의 증거 보존**: 요청 문서 `evidence` 에 판정 당시의 (a)(b)(c) 시각·모듈·경로 요약을 저장한다(이의 제기 시 "판정 근거가 된 기록" 제시 — 약관 초안 제10조④).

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

## 2. 카드별 설계

### 카드 5 B — 개인(PERSONAL) 플랜 허용 + 7일 청약철회

**이미 구현**
- 개인 계정: `src/app/api/companies/create-personal/route.ts:34-47`(회사 "개인용 창고", `planType:'TRIAL'`, 14일), `:84-103`(사용자 `role:'personal'`, `rank:'대표'`, `company_code = uid`).
- 결제 화면 접근: `src/components/billing/billingAccessGuard.ts:16-19` 가 직급 '대표'를 허용 → 개인도 화면엔 들어간다.
- 약관 초안 제5조(TERMS_v2.md:95-113) — 철회·3영업일 환급·공제 가능·사실상 소비자.

**빠진 부분 (근거)**
- 개인은 **결제가 막힘**: `src/app/api/portone/prepare-subscription/route.ts:24`, `pay-with-credits/route.ts:32`, `cancel/route.ts:18`, `resume/route.ts:23` 이 `role !== 'master'` 면 403. 구독 섹션도 숨김 `src/components/settings/SubscriptionSection.tsx:23`. 결제 내역도 못 읽음(`firestore.rules:908-909` master 만).
- **사업자/소비자 구분 근거가 없다**: 대표 가입(`src/app/api/auth/register-master/route.ts:86-101`)이 사업자등록번호를 받지 않고, 결제 기록에도 구매자 유형이 없다. 구분이 없으면 6 A 의 "미사용 조건"을 누구에게도 적용할 수 없다(증명 책임이 회사).
- **결제 화면 문구가 소비자 철회권과 충돌**: `src/app/[lang]/billing/components/PackageBillingSummary.tsx:25` 과 `src/app/[lang]/settings/billing/components/BillingSummaryCard.tsx:131-137,191` — "[필수] … 시스템 사용 이력이 존재할 경우 당월 중도 환불 … 전면 불가", "결제 후 서비스 이용 특성상 중도 환불은 제공되지 않으며". 카드 5 B 는 제17조②5호 예외(개시 후 철회 불가)를 쓰지 않기로 했으므로(그 예외는 C 안), 소비자에게 이 문구는 쓸 수 없다. 공개 환불정책 `src/components/legal/RefundContent.tsx:26-27` 도 같은 취지.
- **계약내용 서면(제13조②) 없음**: 결제 내역은 금액·일자만. 서면을 안 주면 7일이 시작되지 않을 수 있다(제17조①2호).
- 덧붙여 발견: `BillingSummaryCard.tsx:47` `shouldShowExpirationNotice = finalPrice > 0 && endInfo.isFuture` 이면 "기존 남은 이용 기간은 오늘부로 소멸"을 동의시키는데, 서버는 같은 구성이면 만료일 뒤로 이어 붙인다(`verify/route.ts:118-121`, `renewalEndDate.ts:9-31`). 화면이 실제보다 불리하게 말하는 결함 — 동의 상자 교체(C2b) 때 문구를 실제 동작에 맞춘다.

**설계**
1. `isBillingOwner(uid, userData)` = `role==='master'` 또는 (`role==='personal'` 이고 `company_code===uid`). 결제·해지·재개·환불 요청의 역할 검사를 이것으로 교체.
2. **구매자 유형**: 개인(`role:'personal'`) → 항상 `CONSUMER`. 대표(master) → 결제 화면에서 "사업자이며 사업 목적으로 구매합니다" 체크 + 사업자등록번호(10자리 **체크섬 검증**, 국세청 조회는 하지 않음)를 입력하면 `BUSINESS`, 아니면 `CONSUMER`(기본). 서버(`prepare-subscription`)가 판정해 `PendingPayments.buyer_type`·`buyer_brn` 에 박고 `Companies.buyer_profile` 을 갱신(다음 결제 미리 채움). 클라이언트 값은 신뢰하지 않고 개인 역할이면 무시.
3. **철회 규칙**: `CONSUMER` 는 창 안이면 사용 여부와 관계없이 `CONSUMER_WITHDRAWAL_7D` → 전액 환불(공제 안 함 — 시행령 제24조의 공제 범위가 "소모성 부품"·"다수의 동일한 가분물"이라 월 구독이 해당하는지 불명. 약관 초안 제5조③은 "공제할 수 있으며"라 전액 환불과 충돌하지 않음).
4. **창**: `from` = max(결제 시각, 이용 기간 시작), 끝 = `kstEndOfDayAfter(from, {days:7})`. 갱신은 공급(새 기간) 시작부터 센다(제17조①1호 단서 "공급이 늦게 이루어진 경우 공급 시작일부터").
5. **계약내용 서면**: 결제 내역에 "결제 확인서" 보기 — 공급자 정보(Footer 하드코딩을 `src/lib/legal/businessInfo.ts` 상수로 추출해 둘이 공유), 모듈·인원, 가격·결제수단·결제 시기(자동결제면 다음 결제일), 이용 기간, 청약철회·환불 조건 요약 + 약관 링크, 분쟁 처리. 결제 성공 시 인앱 알림에 링크.
6. **화면 노출**: 구독 섹션을 `isBillingOwner` 기준으로, 결제 내역은 서버 API(`GET /api/billing/payments`)로.

**남는 위험**: 체크만 하면 사업자로 분류되므로 "사실상 소비자"(약관 초안 제5조⑥)는 막지 못한다 — **변호사 확인**. 국세청 상태 조회는 `NTS_API_KEY` 가 있을 때 선택적으로 붙일 수 있음(기존 `src/app/api/external-apis/business-check/route.ts` 는 라우트 안에 호출이 박혀 있어 추출 필요 — 지금은 하지 않음).

### 카드 6 A — 월 구독 당월 미환불 + 7일 미사용 전액 환불

**이미 구현**
- 해지(만료일까지 이용, 다음 결제부터 중지): `cancel/route.ts:39-84`. 기간 중 축소 409: `src/lib/billing/midTermProration.ts:63-65`.
- 결제 기록의 산 모듈: `applySubscriptionPayment.ts:194` `purchased_modules`.
- 관리자 수동 환불(PG 취소 + 모듈 회수): `COBIL-admin/src/app/api/admin/refund/route.ts:107-160`, `src/lib/billing/refundModules.ts`.
- 토큰 7일 전액 환불 판정·요청→승인 패턴: `tokenPolicy.ts:157-176`, `src/services/tokens/tokenRefundRequest.ts:23-104`, `COBIL-admin/src/lib/tokens/tokenRefund.ts:36-125`.

**빠진 부분**
- 사용 이력 기록이 없다. `AccessLogs` 는 개인정보 경로 59개만(`accessLogScope`), WORM 은 약 20개 라우트만 → 1.2절 스탬프 신설.
- 고객 환불 요청 경로 없음(관리자만 환불).
- 갱신 결제 기록에 `purchased_modules` 없음(`applySubscriptionPayment.ts:65-70`) → 관리자 환불이 모듈을 모르면 회사 전체를 `EXPIRED`(`admin/refund/route.ts:140-144`).
- 기간 중 추가 결제의 `purchased_modules` 는 **전체 새 구성**(추가분이 아님) → 그 결제를 환불하면 기존 모듈까지 회수된다.
- 관리자 회수 허용목록에 `qms` 누락: `COBIL-admin/src/lib/billing/refundModules.ts:3-11`(MY-DB 카탈로그는 qms 포함 `src/lib/subscription/moduleCatalog.ts:106-115`, 카드 18 판매 재개 후 결함).
- 환불 후 자동결제·다음 결제 정리가 없음(`admin/refund/route.ts:128-160`).

**설계**
1. 결제 기록 보강(C1): `charge_kind` — `INITIAL`(새 구독) · `SAME_CONFIG`(유효 중 같은 구성 재결제 → 만료일 뒤로 연장) · `MID_TERM`(기간 중 추가, 만료일 유지) · `RENEWAL`(자동 갱신). `period_start`, `previous_end_date`·`new_end_date`(연장형), `added_modules`·`seat_changes`(MID_TERM), `credits_applied`, `paid_at`.
2. 판정(C1, 순수): 1.2절. 규칙 결정 `decideRefund({buyerType, now, window, unused})` → `CONSUMER_WITHDRAWAL_7D` / `UNUSED_7D` / 불가(`WINDOW_PASSED`·`USED`).
3. 요청(C2a): `POST /api/billing/refund-requests` — 서버가 판정·근거를 저장, 불가면 409 + 사유(모듈 이름·KST 시각만, 내부 경로·원문 오류 노출 금지). `DELETE …/[paymentId]` 는 REQUESTED 만 취소. `GET` 목록.
4. 실행(C3, 관리자앱): 승인 = PG 전액 취소 후 한 트랜잭션에서 되돌림.
   - `INITIAL` → `purchased_modules` 회수(core 포함이면 전체, 남는 모듈 0이면 `EXPIRED` — 기존 `planModuleRevocation`).
   - `MID_TERM` → `added_modules` 만 회수 + `seat_changes` 를 `from` 으로 복귀.
   - `RENEWAL`·`SAME_CONFIG` → `subscription_end_date = 현재 만료 − (new_end_date − previous_end_date)`(그 사이 보상 연장이 있어도 정확), 결과가 과거면 `EXPIRED`.
   - 공통: `billing.auto_pay=false`, `status='ENDED'`, `end_reason='REFUNDED'`, `next_charge_on` 삭제, `auto_renew=false`, `subscription_revision`·`invite_quota_rev` +1(진행 중 결제 무효화), `serviceCredits += credits_applied`.
   - 반려는 사유 필수. 소비자 철회 반려 시 화면 경고. 소비자 철회는 24시간 미처리 시 관리자앱 크론이 시스템 계정으로 자동 승인(1.3절).
5. 당월 미환불·다음 결제부터 해지: 해지 경로 유지(자동결제용 재작성은 C4a).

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

### 카드 11 A — 장애 시간 기준 무상기간(관리자 기능), 법적 권리 배제 안 함

**이미 구현**: `COBIL-admin/src/app/api/subscriptions/extend/route.ts`(uid 1명 단위, 트랜잭션 없음, 중복 클릭 시 이중 연장, 장애 기록 없음), `subscriptions/credit/route.ts`(SLA 크레딧 원화 지급), 약관 초안 제12조(TERMS_v2.md:254-278).

**빠진 부분**: 장애 시작·종료 기록, 시간→일수 표, 회사 일괄 부여·멱등, 고객 알림, 자동결제 다음 결제일 이동.

**설계(C6)**
1. `POST /api/admin/incidents` — 제목, 시작·종료(KST 입력 → 저장), 제외 사유(사전 공지 점검·고객 귀책·불가항력·부분 기능 오류 — 약관 초안 제12조③; 있으면 보상 0일). 지속 시간은 서버 계산.
2. `POST /api/admin/incidents/{id}/compensate` — 표(1.3절)로 일수 계산 → `subscriptionStatus=='ACTIVE'` 이고 장애 시작 시점에 이용 중이던 회사마다 트랜잭션: 보상 문서가 있으면 건너뜀 / 없으면 만료일 `kstEndOfDayAfter(현재 만료, {days})`, 자동결제면 `next_charge_on` 재계산, 대표 사용자 문서 만료일 동기화, 보상 문서 생성 → 커밋 후 인앱 알림. 1회 100개사, 남은 수를 응답(화면이 반복 호출). `ponytail:` 회사 수가 늘면 커서 배치.
3. 자동결제 다음 결제일이 밀리면 그 결제일 대상 가격 고지는 대상이 어긋나 무효 → 종전 금액 청구(안전한 쪽).
4. 약관 초안 제12조⑥은 "고객이 알려야 부여"인데 설계는 "기록 확인 후 일괄 부여"(더 유리) — 문구 정렬 권고(5절).

### 카드 15 A — 수정세금계산서 외부 발급 안내 + 사유별 작성일 3종

**이미 구현**: 환입일 입력·검증 `src/services/sales/returnDate.ts:28-73`, 반품 결과 화면 1호 정적 문구 `src/app/[lang]/orders/shipments/components/SalesReturnResult.tsx:59`, 세금계산서 저장(`date`=작성일·공급가·세액, `ISSUE_PENDING`) `src/app/api/finance/tax/route.ts:73-88`, 약관 초안 제17조②.

**빠진 부분**: 2호·3호, 계산값 표시·복사, 세금계산서 목록 진입점(`src/app/[lang]/finance/vat/components/VatInvoicesTable.tsx`), 과세유형 전환(②③) 분기, 면책 문구.

**설계(C7)** — 순수 함수 `computeAmendedTaxInvoice({ reason, originalWriteDate, eventDate, supplyDelta, taxTypeChanged })` (시행령 제70조 원문 대조):

| 사유 | 작성일 | 비고란 | 금액 |
|---|---|---|---|
| 1호 환입 | 환입일 | 처음 작성일 | 음(−) |
| 2호 계약해제(공급 안 됨) | 계약해제일 | 처음 작성일 | 음(−), 전액 |
| 3호 공급가액 증감 | 증감 사유 발생일 | (요건 없음) | 추가 +, 차감 − |
| ②③ 과세유형 전환 후 1~3호 | **처음 작성일** | **사유 발생일** | 추가 +, 차감 − |

세액 = 부호 × `vatOf(|공급가|)`(공용 금액 함수 `src/lib/sales/orderAmounts.ts:47-48` 절사). 검증: 날짜 형식, 사유일 ≥ 처음 작성일, 사유일 ≤ 오늘(KST), 금액 0 아님. 화면: 사유 선택 → 계산값 + 복사 버튼 + "참고용 — 발급 의무와 최종 책임은 공급자(사업자)에게 있습니다. 홈택스에서 발급하세요." 반품 결과(1호, 처음 작성일 = 출하일로 미리 채우고 수정 가능)와 매출 세금계산서 행("수정 안내")에 붙인다. 발급 기한은 MCP 근거 미확인 — 안내하지 않는다.

### 카드 17 A — 고정 단가 저장 + 할인율은 등록 시점 환산

**이미 구현**: 정책 상수 `src/lib/sales/clientPrice.ts:2-7`(`DISCOUNT_MODE:'B'` = 이번 문서의 A, 소급 없음), 환산 함수 `:68-72`, 화면 기준가·%·"할인 환산" `src/components/sales/price-list/PriceForm.tsx:24-33,70-73`, 고정 단가·기간·이력·멱등 저장 `src/services/sales/priceList.ts`, 약관 초안 제17조③.

**빠진 부분**: ① 끝전 — 환산은 `Math.round`(`clientPrice.ts:71`), 공용 금액 함수는 절사(`orderAmounts.ts:48,71,79`) → 결정의 "끝전은 공용 금액 함수 규칙"과 불일치. ② 환산 근거(기준가·%)가 남지 않음. ③ 사후 리베이트 구분 문구 없음.

**설계(C7)**: 환산을 `Math.floor`(원 미만 절사)로, 환산 시 메모가 비어 있으면 "기준가 {X}원 −{N}% → {Y}원 (등록 시점 환산)" 자동 기입(스키마 변경 없음, 기존 `note` 필드), 입력란 아래 "사후 리베이트·장려금은 단가표가 아니라 별도 정산으로 처리하세요".

---

## 3. 검토한 대안과 버린 이유

| # | 대안 | 버린 이유 |
|---|---|---|
| 1 | 갱신을 포트원 예약 결제(`/schedule`)로 | 금액이 예약 시점에 고정돼 가격·모듈·동의가 바뀔 때마다 예약 삭제·재생성 필요(레거시 `revokeOldPortOneSchedules` 가 그 흔적), 결제 직전 동의 확인 불가(카드 7), 실패 처리가 웹훅(`Transaction.Failed` 미처리, type 불일치 결함 이력) 의존, 크론과 공존 시 이중 청구. 크론 방식은 금액을 결제 순간 서버에서 계산·검증. 단점(하루 1회 정밀도)은 lead·재시도로 흡수 |
| 2 | 고객 환불 요청을 MY-DB 가 즉시 PG 취소(자동) | PG 취소·모듈 회수 코드가 관리자앱에 이미 있고(복제 = 두 벌 유지), 스탬프 오판(조회성 POST)을 사람이 걸러야 함. 대신 재량 없는 소비자 철회만 24시간 뒤 자동 승인 |
| 3 | 미사용 = 로그인 0건(약관 초안) | 환불 신청 자체가 로그인 / 결제 세션을 이어 쓰면 기록 없음 — 양방향으로 틀림 |
| 4 | 쓰기 라우트 허용목록을 새로 작성 | 135개 라우트 유지 부담. 이미 유지되는 경로→모듈 표 + 메서드로 충분 |
| 5 | 업무 컬렉션마다 `created_at` 조회 | 컬렉션 목록이 계속 바뀌고 읽기 비용·복합 인덱스 증가 |
| 6 | 미동의 회사는 종전 가격으로 영구 유지 | 약관 초안 제9조⑤2(종전 요금으로 남은 기간 → 정기결제 해지)와 다르고 가격표가 회사마다 갈라짐. 사장님이 원하면 `END_NO_CONSENT` 를 "종전 금액 청구"로 바꾸는 한 줄 차이 |
| 7 | 빌링키를 회사 문서에(레거시) | 구성원 전원 읽기 가능 |
| 8 | 개인 결제 내역을 위해 규칙 수정 | 관리자앱과 규칙 패리티·배포가 얽힘. API 가 더 작고 PG 원문도 감춤 |
| 9 | 국세청 사업자 상태 조회 | 분류 목적엔 체크섬 + 사업 목적 확인으로 충분, 키·외부 의존 추가 |
| 10 | 소비자 철회 시 이용분 공제(제18조⑧) | 시행령 제24조 범위에 월 구독이 드는지 불명 — 전액 환불 |
| 11 | 고지 메일 발송 지금 구축 | 인프라·도메인·비밀키 선투자. 인앱 알림 + 동의 클릭으로, 미확인 시 결과는 "인상 미적용·자동결제 종료"(법적으로 안전한 쪽). **단 실제 가격 인상 전에는 메일 수단 필요** |
| 12 | 크론을 `vercel.json` 별도 항목으로 | 지시(디스패처에 붙임) 따름. 처리량 천장은 1.3절 |
| 13 | 키만 등록·카드 변경 경로 | 결제 화면의 같은 구성 재결제로 대체 가능 — 지금은 불요 |

---

## 4. 리스크·엣지케이스

- **이중 청구**: 결정론 paymentId + 선점 트랜잭션 + 정리 후 재시도 + `processedPayments` + "실패 후 PAID → 환불 필요". 남는 틈: 해지 직후 선점된 결제(창 몇 초) → 고객은 미사용 환불 가능.
- **이중 환불**: 요청 상태기계 + PG 사유 태그 + `currentCancellableAmount`.
- **시간초과로 결과를 모르는 결제**: `inflight` 로 남겨 다음 날 `GET` 정리. lead 1일이라 만료 전에 해소.
- **웹훅이 먼저 도착**: 적용 함수가 회사 현재 만료 기준으로 계산·결제일까지 정리 → 크론이 뒤에 와도 `Already processed`.
- **월 길이**: `computeRenewalEndDate` 의 월말 보정 유지. 2월 주기는 가격 고지 하루를 놓쳐 한 주기 미뤄질 수 있음(종전 금액, 안전).
- **크레딧 부분 차감**: 남은 금액이 PG 최소 금액보다 작으면 결제 실패 가능(최소 금액 미확인) → 실패 처리 경로로 흘러 알림.
- **크레딧만으로 된 갱신의 철회**: PG 결제가 아니라 고객 환불 요청은 409(`NOT_PG_PAYMENT`). 소비자가 철회를 원하면 관리자가 크레딧 복원·기간 되돌림을 수동 처리(크레딧은 관리자 지급분뿐이라 드묾). `ponytail:` 생기면 C3 승인에 "크레딧 결제 = 크레딧 복원" 분기 추가.
- **스탬프 공백**: `verifyTokenWithMfa` 를 직접 부르는 업무 라우트 8개(예: `src/app/api/hr/set-claims/route.ts`, `src/app/api/production/pm/route.ts`, `src/app/api/scm/price-master/route.ts`), master 면제 경로(`/api/hr/staff` 등 `userModuleGate.ts:10-19`), 클라이언트 직접 쓰기(공지·알림·회의 등 18파일) — 모두 "미사용" 쪽으로 틀림(고객 유리). 실패한 쓰기 요청도 "사용"으로 잡힘 → 관리자 근거 확인.
- **동시 작업 충돌**: 이 문서를 쓰는 동안에도 다른 세션이 `apiModuleGate.ts`(`0201b41e`)·`accessLogEntry`(`131c6958`)를 연속 커밋했다 → C1 디스패치 전 `git status` 로 `src/lib/audit/**`·`src/lib/subscription/**`·`src/lib/billing/**` 미커밋 0 확인.
- **200줄 래칫**: `api-auth.ts` 199, `applySubscriptionPayment.ts` 199, `applySubscriptionPayment.test.ts` 198, `prepare-subscription/route.ts` 198, `BillingPageContent.tsx` 197, `BillingSummaryCard.tsx` 196, `SubscriptionSection.tsx` 191, `pay-with-credits/route.ts` 189, `useBillingPaymentActions.ts` 187. 라인 가드는 "200줄 초과 파일 수"가 기준선을 넘으면 실패(`scripts/harness/line-guard.mjs:44-54`) → 계약마다 "새 파일로 분리, 기존 파일 순증 ≤ 남은 여유" 명시.
- **로케일 충돌**: 화면 계약(C2b·C4b·C5·C7)은 `src/locales/*.json` 을 같이 고치므로 **병렬 금지**(직렬).
- **관리자앱 크론 시간**: `expire-subscriptions` 에 `maxDuration` 없음 → 자동 승인 추가 시 `maxDuration = 60` + 1회 3건 상한.
- **개인 회사의 직원 가입**: `register-staff/route.ts:103` 은 회사 `planType === 'PERSONAL'` 만 막는데 개인 회사는 `'TRIAL'`/결제 후 `'CUSTOM_MODULES'` → 개인 회사에 직원이 붙을 수 있음(이번 범위 밖, 별도 확인 권고).
- **Firestore 한 트랜잭션에서 같은 문서 다중 update**: 활성화·갱신 적용에서 `applySubscriptionPayment` 의 회사 update 뒤에 `billing.*` update 를 한 번 더 한다. 허용되는 것으로 알고 있으나(쓰기 묶음 순차 적용) 엄격 tx 목은 이를 검증하지 못함 → 실서버(또는 에뮬레이터) 확인 항목.

---

## 5. 약관·문서 수정 필요 (코드와 맞추기 위해 — `_next/legal_20261006/TERMS_v2.md`)

1. **제10조③**: 1호 "로그인한 기록" 삭제. 2호를 "유료 모듈에서 데이터를 만들거나 고치거나 지우는 요청, 내려받기, AI 기능 호출 기록"으로. "이용 기간"은 갱신·연장이면 새 기간 시작부터.
2. **제10조② / 제5조②**: "결제일 **또는 해당 이용 기간이 시작된 날 중 늦은 날**부터 7일".
3. **제9조⑤1**: "변경일 30일 전에 알리고, 그날부터 변경 전까지 동의를 받습니다"(R1/R2 해석 — 변호사).
4. **제9조④**: `[7일]` → 7일, `[재시도]` → "만료 하루 전에 결제하고, 실패하면 하루 간격으로 최대 3회 시도".
5. **제24조①**: 요금·정기결제·환불 개별 통지를 "전자우편으로 따로 보냅니다" — 메일 수단이 없으므로 "서비스 알림과(발송 가능한 경우) 전자우편"으로 조정하거나, 가격 인상·약관 개정 전 메일 발송 계약 별도.
6. **제12조⑥**: "고객이 알려야 부여" → "회사가 장애 기록을 확인해 해당 기간 이용 중이던 고객사에 일괄 부여(누락 시 고객센터)".
7. 공개 환불정책 `src/components/legal/RefundContent.tsx` 는 약관 게시 때 제10조 내용으로 교체(이 계약들 범위 밖, 게시 계약에서).

---

## 6. 사장님 실결제 테스트 필요 지점

1. **PG 정기결제(빌링) 채널 계약 + 포트원 콘솔 채널 키 발급** → `NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY` 설정(사장님 계정 작업).
2. PC·모바일에서 빌링키 발급 → 첫 결제 → 웹훅 도달 → 만료일·다음 결제일 확인(모바일 리다이렉트 파라미터 실측).
3. 갱신: `next_charge_on` 을 오늘로 당긴 테스트 회사로 디스패처 1회 → 결제·연장·결제 기록.
4. 결제 실패(한도 초과 카드) → `PAST_DUE`·알림·다음 날 재시도·3회 후 종료.
5. 환불 승인 → 카드 취소 실제 반영, 모듈 회수·만료일 되돌림.
6. 오류 응답 형태 실측: `AlreadyPaidError` HTTP 상태·`type`, PG 최소 결제 금액, 빌링키 발급에 PG 가 요구하는 고객 정보(지금 일반결제는 전화번호를 `'010-0000-0000'` 으로 보냄 — `useBillingPaymentActions.ts:66`).

---

## 7. 계약 분할 (9개, 각 약 20~30분)

공통 규칙(모든 계약에 그대로 붙일 것): 재해석 금지 · push·커밋 금지(클로드가 커밋) · 규칙·인덱스 배포 금지 · **실제 PortOne 호출 금지(목만)** · `npm install` 금지(정션) · 포그라운드만 · BOM 없이 · owns 밖 수정 금지 · **모든 파일 200줄 이하**(넘으면 새 파일로 분리) · 새 테스트는 **새 파일**에, 기존 단언 삭제·약화 금지(새 필드가 생겨 깨지는 정확 일치 단언은 그 필드를 **추가**만) · `typeof runTransaction`·`create` 존재 검사 같은 SDK 대체 경로 금지 · 트랜잭션은 모든 get 을 첫 쓰기 전에 · 클라이언트 오류 응답에 PG·Firestore 원문 금지(`error-leak` 게이트) · 날짜는 `src/lib/kst.ts` 헬퍼만(`kst-guard`) · 거절 경로 테스트는 **쓰기 0회·PG 호출 0회** 단언 · 트랜잭션 테스트는 엄격 tx 목(MY-DB `src/lib/billing/testing/strictTx.ts`, 관리자앱은 C3 에서 복사본 생성) · `set()` 데이터에 **점(.) 들어간 키·undefined 값 없음** 단언 헬퍼를 새 테스트 파일 안에 정의 · 시작 전 "파일 편집 + CLI 만으로 가능한가 yes/no" 한 줄 · `verify: npm run harness`(클로드가 직접 실행), agy 는 owns 안 vitest 파일만 포그라운드 실행.

### C1 PAY-CORE (MY-DB) — 사용 이력·미사용 판정 코어 + 결제 기록 보강 · risk: high
- **의존**: 없음(첫 웨이브). 디스패치 전 `src/lib/audit/**`·`src/lib/subscription/**` 미커밋 변경 0 확인.
- **owns(기존)**: `src/lib/billing/userModuleGate.ts`, `src/lib/api-auth.ts`, `src/lib/audit/accessLog.ts`, `src/lib/billing/applySubscriptionPayment.ts`, `src/lib/billing/applySubscriptionPayment.test.ts`, `src/lib/billing/applySubscriptionPayment.midterm.test.ts`, `src/app/api/portone/webhook/paymentProcessor.test.ts`, `src/app/api/portone/webhook/paymentProcessor.activate.test.ts`, `src/app/api/portone/verify/route.test.ts`, `src/app/api/portone/pay-with-credits/route.test.ts`
- **owns(신규)**: `src/lib/billing/applyRenewalPayment.ts`(+`.test.ts`), `src/lib/billing/paymentRecordFields.ts`(+`.test.ts`), `src/lib/billing/usageStamp.ts`(+`.test.ts`), `src/lib/billing/usageQuery.ts`(+`.test.ts`), `src/lib/billing/refundEligibility.ts`(+`.test.ts`), `src/lib/billing/userModuleGate.stamp.test.ts`, `REPORT_PAYCORE.md`
- **owns_source**: `ls` 로 위 기존 10개만.
- **작업**
  1. `applySubscriptionPayment.ts` 의 갱신 분기(49-72행)를 `applyRenewalPayment.ts` 로 옮기고 원래 자리는 위임 한 줄. 옮긴 함수는 회사 문서를 (쓰기 전에) 읽어 만료일을 **호출자 값이 아니라** `computeRenewalEndDate(현재 만료, now, 1)` 로 계산하고, 결제 기록에 `charge_kind:'RENEWAL'`, `purchased_modules`(ACTIVE 모듈, `toPurchasedModules`), `period_start`=`previous_end_date`=기존 만료, `new_end_date`, `paid_at`, `credits_applied: pendingData.credits_applied ?? 0`, `buyer_type: pendingData.buyer_type ?? null` 추가. 그 밖의 동작(멱등 throw, 모듈 보존)은 그대로.
  2. `paymentRecordFields.ts`(순수): 비갱신 결제의 `charge_kind`(`MID_TERM` = `midTermGuard` 가 keep / `SAME_CONFIG` = 결제 전 회사가 `isSameModuleConfig` 이고 만료가 now 이후 / 그 외 `INITIAL`), `period_start`, `previous_end_date`·`new_end_date`(SAME_CONFIG), `added_modules`(결제 전 ACTIVE 가 아니던 선택 모듈), `seat_changes`(MID_TERM, 모듈별 extra from→to 가 바뀐 것만), `paid_at`, `credits_applied`, `buyer_type`. `applySubscriptionPayment` 결제 기록 set 에 펼쳐 넣는다(파일 200줄 이하).
  3. `usageStamp.ts`: `queueUsageStamp({cc, uid, path, method, module})` — 기록 조건: (메서드 ∈ POST·PUT·PATCH·DELETE) 또는 (경로가 `/api/export/` 로 시작). 종류 WRITE/DOWNLOAD. 쓰기 = `Companies/{cc}/BillingUsage/last` 에 **중첩 객체** `set(..., {merge:true})`(`modules:{[m]:{at:serverTimestamp(),path,uid,kind}}`, `last_write` 또는 `last_download`). 인스턴스 메모리 10분 스로틀(`(cc,kind,module)`). `after()` 로 응답 뒤 실행, 실패는 로그만(업무 무영향) — `accessLog.ts:122` 와 같은 `try{after(fn)}catch{await fn()}`. 회사 단위 다운로드용 `queueDownloadStamp({cc, uid, screen})` 도.
  4. `userModuleGate.ts` `checkApiModuleAccess` 인자에 선택 `method?`, `uid?` 추가. 마지막 `return { ok: true }` 직전에, 회사 `subscriptionStatus === 'ACTIVE'` 이고 `method`·`uid` 가 있으면 `grantedModule` = `mods` 순서에서 회사가 허용하고 그 사용자 유효 접근에 있는 첫 모듈 → `queueUsageStamp`. 앞쪽 조기 반환(EXEMPT·admin·master 면제·거절)에서는 기록하지 않는다. `api-auth.ts:175-177` 호출 객체에 `method: request.method, uid: tokenResult.uid` 를 **기존 줄에** 덧붙여 줄 수 증가 0.
  5. `accessLog.ts` `recordClientEvent` 에서 `kind === 'DOWNLOAD'` 면 `queueDownloadStamp` 한 줄.
  6. `usageQuery.ts`(서버): `loadUsageSince(db, cc, from)` = `BillingUsage/last` 1회 읽기 + `CoinTransactions` `where('created_at','>',from).orderBy('created_at').limit(100)` 에서 `type==='USAGE'` 첫 건.
  7. `refundEligibility.ts`(순수): `refundWindowEnd(paidAt, periodStart)` = `kstEndOfDayAfter(max(두 값), {days:7})`; `judgeUnused({chargeKind, from, addedModules, seatModules, usage})`(1.2절 규칙, 근거 목록 반환); `decideRefund({buyerType, now, windowEnd, unused})`.
- **테스트(새 파일)**: 스탬프 — 쓰기 메서드 1회 기록 / GET 0회 / `/api/export/` GET 은 DOWNLOAD / 게이트 거절(403·503) 0회 / EXEMPT·master 면제 0회 / TRIAL 회사 0회 / 10분 안 두 번째 0회 / `set` 데이터 점 키·undefined 없음 / grantedModule = 회사 허용 ∧ 사용자 배정 첫 모듈(['sales','scm'] 에서 사용자 scm 만 배정 → scm). 판정 — 창 경계(결제 10/06 15:00 KST → 10/13 23:59:59.999 가능, 10/14 00:00 불가), 갱신은 기간 시작 전 쓰기 무시, 같은 날 결제 전 쓰기 무시, MID_TERM 은 추가 모듈 외 쓰기 무시·다운로드·AI 무시, FULL 은 다운로드·AI 1건이면 사용, 소비자 사용 + 창 안 → `CONSUMER_WITHDRAWAL_7D`, 창 밖 → 불가. 결제 기록 — 갱신 만료일이 호출자 endDate 와 무관하게 현재 만료 +1개월, 이미 처리면 throw + 쓰기 0, `added_modules`(신규 모듈 추가 / 좌석만 → [] + seat_changes), SAME_CONFIG 판정. 엄격 tx 목 사용.

### C2a PAY-REFUND-SERVER (MY-DB) — 개인 결제·구매자 유형·환불 요청·결제 내역 API · risk: high
- **의존**: C1 커밋 후.
- **owns(기존)**: `src/app/api/portone/prepare-subscription/route.ts`, `src/app/api/portone/prepare-subscription/route.seat.test.ts`, `src/app/api/portone/pay-with-credits/route.ts`, `src/app/api/portone/pay-with-credits/route.test.ts`
- **owns(신규)**: `src/lib/billing/billingOwner.ts`(+test), `src/lib/billing/buyerType.ts`(+test), `src/services/billing/subscriptionRefundRequest.ts`(+test), `src/app/api/billing/refund-requests/route.ts`(+`route.test.ts`), `src/app/api/billing/refund-requests/[paymentId]/route.ts`(+`route.test.ts`), `src/app/api/billing/payments/route.ts`(+`route.test.ts`), `REPORT_PAYREFUND_SERVER.md`
- **작업**
  1. `billingOwner.ts` 와 두 결제 라우트의 역할 검사 교체(해지·재개는 C4a 가 재작성하며 교체).
  2. `buyerType.ts`: `parseBuyer(body.buyer, userData)` — personal → CONSUMER 강제, master 가 `{type:'BUSINESS', brn, purposeConfirmed:true}` 면 BRN 10자리 체크섬 검증(실패 400, **쓰기 0**), 아니면 CONSUMER. `prepare-subscription` 이 pending 에 `buyer_type`·`buyer_brn` 저장, 같은 트랜잭션의 회사 update 에 `buyer_profile`(BUSINESS 일 때만). 200줄 이하 — 조립은 helper 로.
  3. `subscriptionRefundRequest.ts` `requestSubscriptionRefund(db, {cc, uid, userData, paymentId, idempotencyKey, now})`: 결제 문서 읽기 → 회사 불일치 404(존재 노출 금지) / 크레딧 결제(`provider==='credits'`·`pay_method==='SERVICE_CREDITS'`) 409 `NOT_PG_PAYMENT` / 환불됨 409 / 창 밖 409 `WINDOW_PASSED` / `buyer_type` 없으면 CONSUMER(보수적) / C1 `loadUsageSince`·`judgeUnused`·`decideRefund` → 사용함(BUSINESS) 409 `USED` + 근거 요약(모듈 이름·KST 시각) / 트랜잭션: 요청 문서가 REQUESTED·PG_REQUESTED 면 같은 응답, COMPLETED 면 409, REJECTED·CANCELLED 면 history 에 쌓고 새 요청 / 생성(1.1절 필드, `due_at = requested_at + 3일`) → WORM 기록(실패 무시). `cancelSubscriptionRefund`(REQUESTED 만, PG_REQUESTED 이후 409), `listSubscriptionRefunds(cc)`.
  4. 라우트: `POST/GET /api/billing/refund-requests`, `DELETE /api/billing/refund-requests/[paymentId]` — `verifyUser` + `isBillingOwner` + `checkRateLimit`(시간당 10회) + Idempotency-Key 형식(8~64, `[A-Za-z0-9_-]`).
  5. `GET /api/billing/payments`: 소유자만, `payments` `where('company_code','==',cc)` 의 허용 필드만(`payment_id, amount, paid_at(KST 문자열), charge_kind, purchased_modules, added_modules, status, buyer_type`) + 같은 회사 환불 요청 상태 결합 + `refundable_until`(KST). `portone_data` 등 원문 제외.
- **테스트 변형 입력**: 다른 회사 결제 404·쓰기 0 / 크레딧 결제 409·쓰기 0 / 창 경계 2건 / BUSINESS 사용 409·쓰기 0 / BUSINESS 미사용 201 / CONSUMER 사용 201(`CONSUMER_WITHDRAWAL_7D`) / 중복 요청 같은 응답·문서 1개 / 반려 후 재요청 history / 갱신 결제 기간 전 사용 → 미사용 / MID_TERM 기존 모듈 쓰기 → 미사용 / `paid_at` 없는 옛 결제 → `created_at` / staff 403 / personal 본인 회사 200 / BRN 체크섬 실패 400·pending 0건 / personal 이 BUSINESS 보내도 CONSUMER / 엄격 tx.

### C2b PAY-REFUND-UI (MY-DB) — 동의 상자·환불 버튼·결제 확인서·개인 노출 · risk: medium
- **의존**: C2a, C7(로케일) 커밋 후.
- **owns(기존)**: `src/app/[lang]/billing/components/PackageBillingSummary.tsx`, `src/app/[lang]/billing/components/BillingSettingsContent.tsx`, `src/app/[lang]/settings/billing/components/BillingSummaryCard.tsx`, `src/app/[lang]/settings/billing/components/BillingPageContent.tsx`, `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts`, `src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts`, `src/app/[lang]/settings/billing/history/components/BillingHistoryContent.tsx`, `src/components/settings/SubscriptionSection.tsx`, `src/components/Footer.tsx`, `src/locales/ko.json`, `src/locales/en.json`, `src/locales/ja.json`, `src/locales/zh.json`
- **owns(신규)**: `src/components/billing/CheckoutConsentBox.tsx`, `src/components/billing/PaymentConfirmationDoc.tsx`, `src/components/billing/RefundRequestButton.tsx`, `src/lib/legal/businessInfo.ts`, `REPORT_PAYREFUND_UI.md`
- **작업**
  1. `CheckoutConsentBox`: 두 결제 카드의 `agreePenalty` 체크 블록을 대체. 소비자 문구 "개인 이용자는 결제일(갱신은 새 이용 기간 시작일)부터 7일 이내에 청약을 철회할 수 있고 3영업일 이내에 환불됩니다. 7일이 지나면 당월 요금은 환불하지 않으며, 해지하면 다음 결제부터 청구되지 않습니다." / 사업자 문구 "결제일부터 7일 이내이고 그 기간에 데이터 생성·수정·삭제, 내려받기, AI 호출 기록이 없으면 전액 환불합니다. 그 밖에는 당월 요금을 환불하지 않으며…". master 에게만 "사업자이며 사업 목적으로 구매합니다" 체크 + BRN 입력(형식 안내). `agreePenalty: boolean` 상태를 `consent: { agreed, buyer }` 로 바꿔 **기존 prop 자리 그대로** 전달(페이지 파일 줄 수 증가 0~1). `shouldShowExpirationNotice` 분기의 "오늘부로 소멸" 문구는 실제 동작(같은 구성 = 만료일 뒤로 연장, 기간 중 변경 = 일할·만료일 유지)에 맞게 바꾼다. 정책 안내의 "중도 환불은 제공되지 않으며" 문구 교체.
  2. `useBillingPaymentActions`: prepare 본문에 `buyer` 추가, 동의 검사 대상 교체.
  3. 결제 내역: 클라이언트 `payments` 쿼리(`BillingHistoryContent.tsx:40`)를 `GET /api/billing/payments` 로. 행마다 `RefundRequestButton`(창 안·성공·진행 중 요청 없음일 때만, 409 사유 표시, 진행 중이면 취소 버튼) + "결제 확인서" → `PaymentConfirmationDoc`(2장 카드 5 설계 5번 항목, `businessInfo` 상수, 약관 버전).
  4. `SubscriptionSection`: `isBillingOwner` 기준 노출(개인 포함). `Footer` 는 `businessInfo` 상수 사용(표시 동일).
  5. 새 문구 4개 언어 키.
- **테스트**: 훅 — buyer 본문 포함, 미동의면 prepare 호출 0회, personal 은 BUSINESS 선택지 없음. 화면 문구는 i18n 게이트로.

### C3 ADM-REFUND (COBIL-admin) — 구독 환불 승인·반려·자동 승인 + qms + 수동 환불 정리 · risk: high
- **의존**: 없음(스키마는 이 문서 1.1절로 고정). 첫 웨이브 병렬 가능.
- **owns(기존)**: `src/lib/billing/refundModules.ts`, `src/lib/billing/refundModules.test.ts`, `src/app/api/admin/refund/route.ts`, `src/lib/billing/refundRequiredStatuses.ts`, `src/components/Sidebar.tsx`, `src/app/api/cron/expire-subscriptions/route.ts`, `src/app/api/cron/expire-subscriptions/route.test.ts`
- **owns(신규)**: `src/lib/testing/strictTx.ts`(MY-DB 같은 이름 파일을 복사), `src/lib/billing/subscriptionRefundPlan.ts`(+test), `src/lib/billing/subscriptionRefund.ts`(+test), `src/app/api/admin/subscription-refunds/route.ts`(+`route.test.ts`), `src/app/api/admin/refund/route.billing.test.ts`, `src/app/subscription-refunds/page.tsx`, `src/components/billing/SubscriptionRefundTable.tsx`, `REPORT_ADM_REFUND.md`
- **작업**
  1. `refundModules.ts` 허용목록에 `qms`.
  2. `subscriptionRefundPlan.ts`(순수): 결제 `charge_kind` 별 되돌림(2장 카드 6 설계 4번) → 회사·사용자 update 맵(점 경로는 `update` 에만).
  3. `subscriptionRefund.ts`: `listSubscriptionRefunds`(REQUESTED·PG_REQUESTED, `due_at` 순, 회사명, 같은 회사 과거 환불 수), `approveSubscriptionRefund(session, requestId)` = `approveTokenRefund`(`src/lib/tokens/tokenRefund.ts:36-125`) 구조 그대로(리스 → `getPaymentInfoV2` → 사유 태그 `SUB_REFUND:{requestId}` 취소 감지 → 없으면 `cancelPaymentV2(id, 태그, {amount, currentCancellableAmount})` → 마무리 트랜잭션: 요청·결제·회사·사용자 재읽기 후 쓰기, 크레딧 복원) + 커밋 뒤 소유자 인앱 알림(`Users/{uid}/Notifications`, MY-DB 와 같은 필드), `rejectSubscriptionRefund`(사유 1~200자, 리스 10분 존중), `autoApproveOverdueConsumer(now, limit=3)`(rule `CONSUMER_WITHDRAWAL_7D`·REQUESTED·`requested_at ≤ now−24h`, 시스템 계정).
  4. 라우트 `GET/POST /api/admin/subscription-refunds`(최고관리자만, 토큰 환불과 같은 등급) + 화면·표(`TokenRefundTable` 구조, 근거·기한 표시, 소비자 반려 경고) + 사이드바 "구독 환불".
  5. `expire-subscriptions` 끝에 자동 승인 호출(`maxDuration = 60`), 실패는 다른 처리에 영향 없음.
  6. 수동 환불 라우트: MID_TERM 이면 `added_modules` 로 회수, 공통으로 `billing.auto_pay=false`·`next_charge_on` 삭제·`auto_renew=false` 추가(새 테스트는 `route.billing.test.ts`).
  7. `refundRequiredStatuses` 에 `UNMATCHED_PAID_REVIEW_REQUIRED`, `RENEWAL_APPLY_FAILED_REVIEW_REQUIRED`, `PAID_AFTER_FAILED_REFUND_REQUIRED`.
- **테스트 변형 입력**: INITIAL 승인(PG 1회·모듈 회수·자동결제 끔·크레딧 복원) / MID_TERM(추가분만·좌석 복귀) / RENEWAL(만료일 = 현재 − (new−previous), 과거면 EXPIRED) / 이미 태그 취소 있음 → PG 취소 0회 / 취소 가능액 < 금액 → 502·리스 뒤 쓰기 0 / 최고관리자 아님 403·쓰기 0 / 크레딧 결제 409 / 반려 사유 없음 400 / 리스 중 반려 409 / 자동 승인: 24h 미만·사업자 규칙 제외, 1회 3건 / qms 포함 결제 회수 / 엄격 tx.

### C4a PAY-AUTOPAY-SERVER (MY-DB) — 플래그·첫 결제 등록·해지/재개·레거시 삭제·웹훅 정리 · risk: high
- **의존**: C1 커밋 후(C2a 와 병렬 가능 — 파일 겹침 없음).
- **owns(기존)**: `src/app/api/portone/verify/route.ts`, `src/app/api/portone/cancel/route.ts`, `src/app/api/portone/cancel/route.test.ts`, `src/app/api/portone/resume/route.ts`, `src/app/api/portone/resume/route.nobillingkey.test.ts`, `src/app/api/portone/webhook/route.ts`, `src/app/api/portone/webhook/paymentProcessor.ts`, `src/app/api/portone/webhook/paymentResolver.ts`, `src/app/api/portone/webhook/route.test.ts`, `src/app/api/portone/webhook/paymentResolver.test.ts`, `src/app/api/portone/webhook/paymentResolver.fix2.test.ts`, `src/app/api/portone/webhook/paymentProcessor.test.ts`, `src/app/api/portone/subscribe/route.ts`, `src/app/api/portone/subscribe/subscribeTransaction.ts`, `src/app/api/portone/subscribe/route.behavior.test.ts`, `src/app/api/portone/subscribe/route.behavior2.test.ts`, `src/app/api/portone/upgrade/calculate/route.ts`, `src/app/api/portone/upgrade/calculate/route.test.ts`, `src/app/api/portone/upgrade/portone-service.ts`, `src/app/api/portone/upgrade/pricing.ts`, `src/app/api/portone/upgrade/pricing.test.ts`, `src/app/api/portone/upgrade/route.behavior.test.ts`, `src/app/api/public/feature-flags/route.ts`, `src/lib/legal/policyVersions.ts`
- **owns(신규)**: `src/lib/billing/applyVerifiedSubscription.ts`(+test), `src/lib/billing/monthlyPrice.ts`(+test), `src/lib/billing/autoPayFlag.ts`(+test), `src/lib/billing/portoneBilling.ts`(+test), `src/services/billing/autoPayActivate.ts`(+test), `src/app/api/portone/billing-key/activate/route.ts`(+`route.test.ts`), `src/app/api/billing/auto-pay/route.ts`(+`route.test.ts`), `REPORT_AUTOPAY_SERVER.md`
- **작업**
  1. `verify/route.ts:102-137` 트랜잭션 본문을 `applyVerifiedSubscription.ts` 로 추출 — **`tx` 를 받는 형태**(`applyVerifiedSubscriptionInTx(tx, db, {paymentId, pendingData, paymentData, now, provider})`)와 그것을 `runTransaction` 으로 감싼 형태 둘. verify 는 감싼 형태 사용(동작 동일 — 기존 verify 테스트 무수정 통과가 기준).
  2. `monthlyPrice.ts`: `paymentResolver.ts:15-41` `calculateExpectedRenewalAmount` 를 그대로 옮김(현재 모듈 가격 + 회사에 저장된 좌석 단가).
  3. `autoPayFlag.ts`: 서버에서 `SystemSettings/FeatureFlags.isAutoPayReady` 읽기, 없거나 오류면 false. 공개 플래그 API 에 `isAutoPayReady` 추가.
  4. `portoneBilling.ts`: `payWithBillingKey(paymentId, {billingKey, orderName, customerId, amount})`(`POST /payments/{id}/billing-key`, 10초), `getPayment(id)`, `deleteBillingKey(key)` — 결과를 `{ok}|{error: 'ALREADY_PAID'|'DECLINED'|'KEY_INVALID'|'UNKNOWN'}` 로 정규화(원문은 서버 로그만).
  5. `autoPayActivate.ts` + `POST /api/portone/billing-key/activate`: `verifyUser`·`isBillingOwner`(C2a 의 helper 가 없으면 이 계약에서 같은 내용으로 만들지 말고 C2a 후 디스패치)·플래그 꺼짐 503·동의 `version === BILLING_CONSENT_VERSION` 아니면 400 → PendingPayments(type subscription·PENDING·미만료·소유·`amount_source:'server'`) → `pg_requested_at` 10분 리스(트랜잭션, 리스 중 409) → `payWithBillingKey(pendingId, …)` → 성공·ALREADY_PAID 면 `getPayment` + `validateSubscriptionPayment` → 한 트랜잭션에서 **먼저 `Private/billing` 을 읽고** `applyVerifiedSubscriptionInTx` 호출 뒤 `Private/billing` set(이전 ACTIVE 키는 REPLACED) + `Companies.billing`(auto_pay true, status ACTIVE, `locked_amount` = MID_TERM 이면 `prorated_from_monthly`, 아니면 `amount + credits_applied`, `next_charge_on = kstDateStringAfterDays(-lead, 새 만료)`, 동의 기록) + pending 에 `billing_consent`. ALREADY_PAID 경로에서 받은 키는 저장 안 함 + `deleteBillingKey`. 거절 → 400(정규화 사유), pending 그대로(다른 카드로 재시도 가능). 적용 실패(`*_REFUND_REQUIRED`) → 키 저장 안 함.
  6. `GET /api/billing/auto-pay`: 상태·카드 표시·다음 결제일·동의 금액·현재 월 금액 미리보기(재개 동의용).
  7. `cancel` 재작성(2장 카드 10 설계 3번, 예약 삭제 호출 제거, 소유자 검사), `resume` 재작성(설계 4번: 키 ACTIVE 면 동의 본문 필수·`locked_amount = monthlyPrice`, 키 없으면 기존 철회 동작).
  8. 삭제: `subscribe/**` 4파일, `upgrade/calculate/**`·`upgrade/pricing*`·`upgrade/portone-service.ts`; `upgrade/route.behavior.test.ts` 의 `vi.mock('./portone-service')` 제거(410 단언은 유지).
  9. 웹훅: 다음 달 예약(`route.ts:111-136`)과 `scheduleNextRecurringPayment` 삭제. `paymentResolver.ts:51-101`(PendingPayments 없는 결제)을 "`PendingPayments/{id}` 를 `create` 로 `UNMATCHED_PAID_REVIEW_REQUIRED`(company_code·uid·amount·portone 상태만) 기록 후 200, 이미 있으면 200" 으로 교체.
  10. `BILLING_CONSENT_VERSION` 상수.
- **테스트 변형 입력**: 플래그 꺼짐 503·PG 0·쓰기 0 / 동의 버전 불일치 400·PG 0 / 남의 pending 403 / 만료 pending 409 / 리스 중 두 번째 호출 409·PG 0 / 성공 → 키·billing 저장, 금액 = pending.amount / ALREADY_PAID → 조회 후 적용, 키 미저장·삭제 1회 / 거절 → 400·쓰기는 리스 해제만 / 적용 실패 → 키 미저장 / 해지 → next_charge_on 삭제·PG 0 / 재개 동의 없음 400 / 웹훅 no-pending → review 기록·적용 0 / 웹훅이 예약 API 를 부르지 않음(호출 0).

### C4b PAY-AUTOPAY-UI (MY-DB) — 결제 화면 자동결제 선택·발급·구독 상태 · risk: medium
- **의존**: C2b·C4a 커밋 후.
- **owns(기존)**: `src/components/billing/CheckoutConsentBox.tsx`, `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts`, `src/components/settings/SubscriptionSection.tsx`, `src/contexts/FeatureFlagContext.tsx`, `src/locales/ko.json`, `src/locales/en.json`, `src/locales/ja.json`, `src/locales/zh.json`
- **owns(신규)**: `src/app/[lang]/settings/billing/components/useAutoPayCheckout.ts`(+`.test.ts`), `src/components/billing/AutoPayStatus.tsx`, `REPORT_AUTOPAY_UI.md`
- **작업**: 동의 상자에 결제 방식(매월 자동결제 / 이번 달만) — 플래그·채널 키가 둘 다 있을 때만, 자동이면 약관 초안 제9조③ 4항목(주기·다음 결제 예정일, 금액 구성, 결제수단·매월 자동, 해지 방법·효과)과 별도 체크(미리 체크 금지). `useAutoPayCheckout`: prepare → `requestIssueBillingKey({ storeId, channelKey: NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY, billingKeyMethod:'CARD', issueName, customer:{customerId: uid, fullName, email} })` → activate. 모바일 리다이렉트 대비 pending ID·동의를 `sessionStorage` 에 두고 복귀 시 쿼리의 `billingKey`/`code` 로 이어서 처리(파라미터 이름은 실기기 확인). `AutoPayStatus`(구독 섹션): `GET /api/billing/auto-pay` 표시, 해지, 재개(금액·다음 결제일 보여 주고 동의). `FeatureFlagContext` 에 `isAutoPayReady`.
- **테스트**: 플래그 꺼짐 → 발급 호출 0 / 미동의 → 발급 0 / 발급 오류 코드 → activate 0 / 성공 → activate 1회(pending ID 그대로).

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

### C6 ADM-SLA-POLICY (COBIL-admin) — 장애 무상기간·결제 정책 설정·자동결제 플래그·가격 인상 경고 · risk: medium
- **의존**: C3 커밋 후(사이드바·strictTx).
- **owns(기존)**: `src/app/api/admin/pricing/route.ts`, `src/components/settings/AdminPricingSection.tsx`, `src/components/Sidebar.tsx`, `src/app/settings/page.tsx`
- **owns(신규)**: `src/lib/billing/billingPolicy.ts`(+test — MY-DB 와 같은 기본값·범위, 복사), `src/lib/billing/slaCompensation.ts`(+test), `src/app/api/admin/billing-policy/route.ts`(+`route.test.ts`), `src/app/api/admin/feature-flags/global/route.ts`(+`route.test.ts`), `src/app/api/admin/incidents/route.ts`(+`route.test.ts`), `src/app/api/admin/incidents/[id]/compensate/route.ts`(+`route.test.ts`), `src/app/incidents/page.tsx`, `src/components/settings/BillingPolicySection.tsx`, `src/components/settings/PricingIncreaseWarning.tsx`, `src/app/api/admin/pricing/route.increase.test.ts`, `REPORT_ADM_SLA.md`
- **작업**: 2장 카드 11 설계 + 결제 정책 GET/POST(최고관리자, 범위 검증, 감사 로그) + 전역 `isAutoPayReady` 토글(불리언만) + 가격 저장 시 기존 값과 비교해 인상(가격↑·할인율↓)이면 응답에 `auto_pay_companies`(`count()`) → 경고 컴포넌트. `AdminPricingSection.tsx`(이미 223줄)는 경고 컴포넌트 삽입 1줄만.
- **테스트**: 단계 경계(2h59m→0, 3h→1, 11h59m→1, 12h→3, 24h→7) / 제외 사유 → 0일·쓰기 0 / 재실행 → 이중 연장 0 / ACTIVE 아닌 회사 제외 / 자동결제 회사 결제일 이동 / 정책 범위 밖 400·쓰기 0 / 최고관리자 아님 403·쓰기 0 / 플래그 비불리언 400.

### C7 TAX-PRICE (MY-DB) — 수정세금계산서 안내 3종 + 단가 끝전·근거·리베이트 문구 · risk: low
- **의존**: 없음(첫 웨이브, C1 과 파일 겹침 없음).
- **owns(기존)**: `src/app/[lang]/orders/shipments/components/SalesReturnResult.tsx`, `src/app/[lang]/finance/vat/components/VatInvoicesTable.tsx`, `src/lib/sales/clientPrice.ts`, `src/lib/sales/clientPrice.test.ts`, `src/components/sales/price-list/PriceForm.tsx`, `src/locales/ko.json`, `src/locales/en.json`, `src/locales/ja.json`, `src/locales/zh.json`
- **owns(신규)**: `src/lib/finance/amendedTaxInvoice.ts`(+`.test.ts`), `src/components/finance/AmendedTaxInvoiceGuide.tsx`, `src/lib/sales/clientPrice.floor.test.ts`, `REPORT_TAXPRICE.md`
- **작업**: 2장 카드 15·17 설계. `clientPrice.test.ts` 는 반올림 단언만 절사 값으로 바꾸고 다른 단언은 그대로, 새 경계 케이스는 `clientPrice.floor.test.ts`.
- **테스트**: 사유 3종 × 과세유형 전환 여부 / 음수·세액 부호 / 사유일 < 처음 작성일 400 성격의 오류 / 미래 날짜 오류 / 0원 오류 / 환산 절사(9,999 × 0.9 = 8,999.1 → 8,999).

---

## 8. 디스패치 순서

| 웨이브 | 병렬 | 조건 |
|---|---|---|
| W1 | C1(MY-DB 서버) · C7(MY-DB 화면) · C3(관리자앱) | 파일 겹침 없음, 로케일은 C7 만 |
| W2 | C2a(MY-DB) → C4a(MY-DB) · C6(관리자앱) | C2a 는 C1 뒤, C4a 는 C2a 커밋 직후 시작(`isBillingOwner` 사용, 파일 겹침은 없음 — 해지·재개는 C4a 만). C6 은 C3 뒤, C2a·C4a 와 병렬 |
| W3 | C2b | C2a·C7 뒤(로케일 직렬) — **여기까지가 유료 개통 최소선**(C1·C2a·C2b·C3 + 약관 게시) |
| W4 | C4b | C2b·C4a 뒤 |
| W5 | C5 | C4a·C4b 뒤 → 사장님 실결제 테스트(6절) |

C4a 의 `isBillingOwner` 는 C2a 산출물이라 C4a 를 C2a 와 병렬로 돌리려면 C4a 에 같은 helper 를 만들게 하지 말고 **C2a 커밋 직후** C4a 를 띄운다(W2 안에서 순차 시작). 더 적은 왕복을 원하면 C2a+C2b, C4a+C4b 를 각각 한 계약(번호 항목별 판정)으로 묶을 수 있다(각 약 35~40분).

---

## 9. 미확인(추측) 목록

- 포트원: 실패 paymentId 재사용, `AlreadyPaidError` HTTP 상태·`type` 필드명, `GET /billing-keys` 응답 필드, 모바일 리다이렉트 쿼리 이름, PG 최소 결제 금액, 정기결제 채널 필수 고객 정보 — **설계는 의존하지 않음**, 6절 실측.
- 법 해석(변호사): 시행령 제20조의2 "전 30일"의 R1/R2, 고객이 고른 업그레이드가 제13조⑥ 대상인지, 시행령 제24조 공제 범위의 월 구독 해당성, 체크 방식 사업자 분류와 "사실상 소비자", 사업자 환불의 3영업일 기산("승낙한 날").
- 세무(세무사): 카드 결제 구독에 세금계산서를 발급하지 않는 처리, 수정세금계산서 발급 기한.
- 재시도 3회·사전 안내 7일·장애 표 수치는 경쟁사 관행·초안 값이며 사장님이 관리자 설정으로 바꿀 수 있다.
- Firestore 한 트랜잭션 안 같은 문서 다중 update — 허용으로 알고 있으나 엄격 tx 목이 못 잡음, 실서버 확인.
- Vercel Hobby 함수 최대 시간: 디스패처가 이미 `maxDuration = 60` 으로 돌고 있다는 사실에 기댐(플랜 한도 문서는 이번에 확인 안 함).

---

## 결정 카드

- **결정** — 7건을 계약 9개로 나눠 구현한다. 핵심은 ① "미사용"을 **유료 모듈 쓰기 요청·내려받기·AI 호출 0건**으로 정의하고 기존 모듈 게이트 한 곳에서 기록, ② 자동결제는 **포트원 예약이 아니라 일일 크론이 결정론 결제 ID 로 즉시 결제**, ③ 가격 인상은 회사별 **동의 금액 고정 + 결제일 정확히 30일 전 고지 + 결제 전 동의**, ④ 환불은 **고객 요청 → 관리자 승인**(토큰 환불 구조 재사용) + 소비자 철회만 24시간 뒤 자동 승인.
- **이유** — 로그인 기준은 환불 신청 자체가 사용이 되어 판정이 양방향으로 틀린다. 예약 결제는 금액이 예약 시점에 굳어 동의·가격 변경과 충돌하고 실패가 웹훅에 묶인다. 레거시 빌링키 경로는 재시도 이중과금·빌링키 노출·구 가격표라 고쳐 쓰기보다 지우는 편이 작다. 관리자앱에 PG 취소·모듈 회수가 이미 있어 두 벌을 만들지 않는다.
- **제약** — Vercel 무료(크론 하루 1회, 함수 60초), Firestore 무료 쓰기 한도(스탬프 10분 스로틀), 메일 인프라 없음(인앱 알림만), 규칙·인덱스는 두 저장소 바이트 동일 게이트(그래서 변경 0으로 설계), 200줄 래칫·로케일 직렬, PG 정기결제 채널 미계약, 법 해석 쟁점은 변호사 확인 전제.
- **다음 확인** — ① W1(C1·C7·C3) 디스패치 전 MY-DB `src/lib/audit/**`·`src/lib/subscription/**` 미커밋 0 확인. ② 약관 5절 7개 문구를 법무 묶음에 반영(특히 제10조③ 로그인 삭제). ③ 사장님: PG 정기결제 채널 계약·채널 키(6절 1번). ④ C5 후 실결제 테스트 6항목. ⑤ 범위 밖 발견 2건 별도 처리 — 결제 화면의 "남은 기간 오늘부로 소멸" 오인 문구(C2b 에 포함), 개인 회사 직원 가입 가능성(`register-staff/route.ts:103`).
