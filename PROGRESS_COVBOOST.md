# PROGRESS_COVBOOST — 결제 가입·업그레이드 동작 테스트 및 커버리지 결과

## 1. 경우별 테스트 결과 표

| 번호 | 검증 경우 | `/api/portone/subscribe` 동작 결과 | `/api/portone/upgrade` 동작 결과 |
| :--- | :--- | :--- | :--- |
| **1** | **로그인 없음** | 401 반환 (`verifyUser` 오류), PortOne·DB 호출 0회 | 401 반환 (`verifyUser` 오류), PortOne·DB 호출 0회 |
| **2** | **입력 검증 실패** | `billingKey`, `orderId`, `amount` 누락 시 400<br>`PendingPayments` 미존재 시 404<br>`company_code`/`uid` 누락 시 400<br>부수효과 0회 | `extraSeats` 포함 시 400<br>필수값(`company_code`, `uid`, `targetPlanType`) 누락 시 400<br>회사 미존재 시 404<br>`billingKey` 누락 시 400<br>부수효과 0회 |
| **3** | **금액 검증** | 클라이언트 전달 `amount`와 `PendingPayments.amount` 불일치 시 400 거부 및 부수효과 0회 | 클라이언트 전달 `finalAmount`/`amount`는 전적으로 무시되고 서버 `calculateUpgradeAmount` 계산값(일할계산)이 결제 및 DB에 강제 적용됨 |
| **4** | **중복 (멱등성)** | 이미 `SUCCESS` 상태인 주문 ID 재호출 시 200 반환, PortOne 결제 및 DB 추가 쓰기 0회 (멱등 보장) | **[결함 후보]** 요청 본문에 `idempotencyKey`가 없고 매번 무작위 `newPaymentId`를 발급하여 동시/중복 호출 시 이중 결제 및 스케줄 갱신 부수효과 발생 |
| **5** | **PortOne 호출 실패** | 결제 fetch throw 시 500 반환 (내부 오류 마스킹)<br>PortOne 응답 400 또는 FAILED 시 400 반환<br>구독 상태 변경 및 DB 쓰기 0회 | 즉시 결제 fetch throw 시 500 반환 (내부 오류 마스킹)<br>즉시 결제 응답 400 또는 승인 거절 시 400 반환<br>구독 변경 및 DB 쓰기 0회 |
| **6** | **정상 경로** | 200 성공 응답<br>`BASIC`->`COMPANY_5`, `PRO`->`COMPANY_10`, `PREMIUM`->`COMPANY_15`<br>PortOne 결제(1회) 및 스케줄 예약(1회)<br>Companies, Users, payments, processedPayments 기록 1회 반영 | 200 성공 응답<br>`BASIC`->`COMPANY_5`, `PRO`->`COMPANY_10`, `PREMIUM`->`COMPANY_15`<br>`finalAmount > 0`: 즉시 결제 1회, 구 스케줄 취소, 새 스케줄 예약, payments 생성, 플랜 갱신<br>`finalAmount === 0`: 즉시 결제 생략, payments 미생성, 스케줄 갱신 및 플랜 갱신 |
| **7** | **권한 검사** | `authUid !== uid` -> 403<br>`userData.company_code !== company_code` -> 403<br>`userData.role !== 'master'` -> 403<br>부수효과 0회 | `authUid !== uid` -> 403<br>`userData.company_code !== company_code` -> 403<br>`userData.role !== 'master'` -> 403<br>부수효과 0회 |

---

## 2. [결함 후보] 목록

### 결함 1: `POST /api/portone/upgrade` 동시/중복 호출 시 이중 결제 위험 (Idempotency Key 부재)
- **위치**: `src/app/api/portone/upgrade/route.ts:67`
- **코드 스니펫**:
  ```ts
  // src/app/api/portone/upgrade/route.ts
  67: const newPaymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}_upgrade`;
  ...
  70: if (finalAmount > 0) {
  71:   const paymentResult = await executeImmediateUpgradePayment({
  72:     newPaymentId,
  ...
  ```
- **현상 및 원인**:
  - API 요청 본문(`body`)에 클라이언트 멱등성 키(`idempotencyKey`)나 주문 식별자(`orderId`)를 전달받거나 검증하는 인터페이스가 전혀 존재하지 않음.
  - 요청이 도달할 때마다 타임스탬프와 난수 기반의 새로운 `newPaymentId`를 즉석 생성하여 포트원 단건 결제(`executeImmediateUpgradePayment`)를 호출함.
  - 사용자의 더블클릭, 일시적인 네트워크 지연으로 인한 프론트엔드/클라이언트 자동 재시도 발생 시, 2건의 요청이 병렬로 실행되어 사용자의 빌링키로 단건 결제가 각각 1회씩 총 2회(이중 과금, Double Charge) 실행됨.
  - 순차적으로 중복 호출되더라도 포트원의 이전 스케줄 취소 및 신규 스케줄 재등록이 불필요하게 반복 실행되고, 회사의 `subscription_end_date`가 매번 호출 시점 기준 1개월 뒤로 밀려나는 데이터 오염 발생.
- **재현 입력**:
  ```json
  {
    "company_code": "COMP_01",
    "uid": "user_master_1",
    "targetPlanType": "PRO"
  }
  ```
  동일한 페이로드를 병렬(`Promise.all([POST(...), POST(...)])`)로 전송할 경우 포트원 결제(`executeImmediateUpgradePayment`)가 2회 호출되어 각각 200 성공을 반환함.
- **테스트 케이스**:
  `src/app/api/portone/upgrade/route.behavior.test.ts` 내
  `it('[결함 후보] POST /api/portone/upgrade: 요청 본문에 멱등성 키가 없고 매번 무작위 결제ID가 발급되어 동시/중복 호출 시 이중 결제 및 부수효과 중복 실행 (src/app/api/portone/upgrade/route.ts:67)')`

---

## 3. 커버리지 실측 수치

`npx vitest run --coverage --coverage.reporter=json-summary` 측정 결과 (목표치 각 70% 대비 대폭 초과 달성):

### 정기결제 가입 (`/api/portone/subscribe`)
- `src/app/api/portone/subscribe/route.ts`: **98.21%** (55 / 56 lines)
- `src/app/api/portone/subscribe/subscribeTransaction.ts`: **88.23%** (15 / 17 lines)
- **합계 커버리지**: **95.89%** (70 / 73 lines) (목표 70% 대비 +25.89%p 초과)

### 요금제 업그레이드 (`/api/portone/upgrade`)
- `src/app/api/portone/upgrade/route.ts`: **100.00%** (50 / 50 lines)
- `src/app/api/portone/upgrade/portone-service.ts`: **100.00%** (23 / 23 lines)
- `src/app/api/portone/upgrade/pricing.ts`: **93.75%** (45 / 48 lines)
- **합계 커버리지**: **97.52%** (118 / 121 lines) (목표 70% 대비 +27.52%p 초과)

---

## 4. Verify 최종 실행 결과 (끝 10줄)

명령어: `cmd /c "npx tsc --noEmit -p . && npx vitest run src/app/api/portone/subscribe/route.behavior.test.ts src/app/api/portone/upgrade/route.behavior.test.ts src/app/api/portone/verify src/app/api/portone/upgrade/pricing.test.ts"`
Exit Code: `0`

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el3


 Test Files  7 passed (7)
      Tests  89 passed (89)
   Start at  06:47:26
   Duration  1.64s (transform 817ms, setup 0ms, import 7.54s, tests 185ms, environment 1ms)
```
