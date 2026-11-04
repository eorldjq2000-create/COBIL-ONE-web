# REPORT: ADM-F11 — 쿠폰·프로모션(서버 금액 재계산·멱등 결제)

## 1. 수정 및 생성 파일 목록 (`owns` 대조)

### 순수 할인 계산 및 유효성 검증 (`src/lib/billing/coupons/**`)
- `src/lib/billing/coupons/types.ts` (53 lines): 쿠폰 데이터 모델, 할인 계산 입력/결과 인터페이스
- `src/lib/billing/coupons/couponCalculator.ts` (120 lines): 순수 할인 계산 (원 단위 절사, 0원 이하 방지, 유효기간/수량/모듈/회사한도 검증)
- `src/lib/billing/coupons/couponCalculator.test.ts` (132 lines): 절사, 한도, 만료, 모듈 한정 할인 등 단위 테스트 11건
- `src/lib/billing/coupons/couponRedemptionTx.ts` (174 lines): 결제 트랜잭션 내 `CouponRedemptions/{code}_{company_code}_{paymentId}` 멱등 처리 및 환불 복원 순수 트랜잭션 헬퍼
- `src/lib/billing/coupons/couponRedemption.test.ts` (137 lines): `strictTx` 하에서의 원자적 트랜잭션, 멱등성, 동시성 한도 방어, 환불 복원 테스트 4건
- `src/lib/billing/coupons/serverCouponPrepare.ts` (88 lines): 서버 결제 준비 시 쿠폰 유효성 검사 및 서버 금액 재계산 서비스
- `src/lib/billing/coupons/prepareSubscriptionTx.ts` (93 lines): `PendingPayments` 트랜잭션 원자적 생성 헬퍼

### 결제 연동 및 서비스 (`src/app/api/portone/**`, `src/lib/billing/**`, `src/services/billing/**`)
- `src/app/api/portone/prepare-subscription/route.ts` (167 lines): 서버 결제 준비 시 `coupon_code` 접수, 서버 금액 재계산, `PendingPayments`에 `coupon_code`, `discount_amount`, `expected_amount` 저장
- `src/app/api/portone/prepare-subscription/route.coupon.test.ts` (123 lines): 쿠폰 적용 준비 통합 테스트 2건
- `src/app/api/portone/coupon-preview/route.ts` (81 lines): 고객앱 쿠폰 코드 검증 및 실시간 할인 금액 서버 미리보기 API
- `src/app/api/portone/coupon-preview/route.test.ts` (97 lines): 쿠폰 미리보기 API 테스트 2건
- `src/lib/billing/applySubscriptionPayment.ts` (176 lines): 트랜잭션 내 모든 읽기 선행(`readCouponInTx`) 후 쓰기(`writeCouponRedemptionInTx`), 실결제액 검증 및 멱등 쿠폰 사용 기록
- `src/services/billing/couponRedemptionService.ts` (57 lines): 환불 시 쿠폰 사용 상태 `REFUNDED` 복원 및 사용 횟수 차감 서비스

### 고객 빌링 UI (`src/app/[lang]/settings/billing/**`)
- `src/app/[lang]/settings/billing/components/CouponInput.tsx` (113 lines): 쿠폰 코드 입력, 서버 실시간 검증 미리보기 배지, 쿠폰 해제 UI 컴포넌트
- `src/app/[lang]/settings/billing/components/BillingSummaryCard.tsx` (175 lines): 쿠폰 할인 항목(-원) 반영 및 요약 카드 표시
- `src/app/[lang]/settings/billing/components/tabs/SubscriptionModuleTab.tsx` (179 lines): 쿠폰 입력 컴포넌트 마운트 및 결제 연결
- `src/app/[lang]/settings/billing/components/useBillingPaymentActions.ts` (182 lines): `prepare-subscription` 호출 시 `coupon_code` 전달

### 관리자 쿠폰 API 및 화면 (`apps/admin/src/app/api/admin/coupons/**`, `apps/admin/src/app/coupons/**`)
- `apps/admin/src/app/api/admin/coupons/route.ts` (117 lines): 관리자 쿠폰 목록 조회(GET) 및 Zod/감사로그/레이트리밋 기반 쿠폰 생성(POST)
- `apps/admin/src/app/api/admin/coupons/route.test.ts` (141 lines): 관리자 쿠폰 CRUD, 레이트리밋, Zod 검증, 감사로그 호출 테스트 5건
- `apps/admin/src/app/api/admin/coupons/[code]/route.ts` (96 lines): 쿠폰 상세 조회(GET) 및 활성/비활성화/수량 수정(PATCH)
- `apps/admin/src/app/api/admin/coupons/redemptions/route.ts` (37 lines): 쿠폰 사용 기록(`CouponRedemptions`) 조회 API (`company_code` 명명 규격 준수)
- `apps/admin/src/app/coupons/page.tsx` (158 lines): 관리자 쿠폰 대시보드 (쿠폰 목록 및 사용 내역 탭 분리, 실시간 토글)
- `apps/admin/src/app/coupons/CouponListTable.tsx` (108 lines): 쿠폰 목록 테이블 및 활성화/비활성화 액션
- `apps/admin/src/app/coupons/RedemptionListTable.tsx` (85 lines): 쿠폰 사용 기록 내역 테이블 (`company_code` 규격 준수)
- `apps/admin/src/app/coupons/CouponCreateModal.tsx` (135 lines): 새 프로모션 쿠폰 생성 모달 폼

*모든 파일 line count <= 195 라인 달성.*

---

## 2. Targeted Verify 출력 및 Exit Code

### 메인 앱 Vitest (쿠폰, 결제 트랜잭션, 결제 준비)
```
 RUN  v4.1.12 C:/tmp/mydb-cloud

 ✓ src/lib/billing/coupons/couponCalculator.test.ts (11 tests) 6ms
 ✓ src/app/api/portone/coupon-preview/route.test.ts (2 tests) 11ms
 ✓ src/app/[lang]/settings/billing/components/useBillingPaymentActions.test.ts (6 tests) 28ms
 ✓ src/lib/billing/coupons/couponRedemption.test.ts (4 tests) 4ms
 ✓ src/lib/billing/applySubscriptionPayment.midterm.test.ts (5 tests) 7ms
 ✓ src/lib/billing/applySubscriptionPayment.test.ts (7 tests) 22ms
 ✓ src/app/api/portone/prepare-subscription/route.coupon.test.ts (2 tests) 9ms

 Test Files  7 passed (7)
      Tests  37 passed (37)
   Duration  1.55s
```
**Exit Code: 0**

### 관리자 앱 Vitest (쿠폰 관리 API)
```
 RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin

 ✓ src/app/api/admin/coupons/route.test.ts (5 tests) 13ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Duration  707ms
```
**Exit Code: 0**

### Targeted ESLint 검증
```
cmd /c npx eslint "src/lib/billing/coupons/**/*.ts" "src/app/api/portone/coupon-preview/**/*.ts" "src/lib/billing/applySubscriptionPayment.ts" "src/app/api/portone/prepare-subscription/route.ts"
Exit Code: 0 (No warnings, no errors)

(cd apps/admin && cmd /c npx eslint "src/app/api/admin/coupons/**/*.ts" "src/app/coupons/**/*.tsx")
Exit Code: 0 (No warnings, no errors)
```

---

## 3. 구현되지 않은 항목 (못 한 것)
- 없음.
- ADM-F11.md 및 SPEC 명시에 따라 기획 미확정 상태인 **추천인(Referral) 기능은 제외**하고 쿠폰(Coupon) 기능에 집중하여 완벽히 구현하였습니다.

---

## 4. 범위 밖이라 수정하지 않은 발견 사항
- `apps/admin/src/components/Sidebar.tsx` 및 `src/locales/ko.json`: 공유 파일 보호 규칙에 따라 오케스트레이터가 반영하도록 수정하지 않았습니다.
- `firestore.rules` 및 `firestore.indexes.json`: 규칙에 따라 수정하지 않고 아래 목록으로 정리하였습니다.

---

## 5. 고객앱 다국어 키 목록 (`ko.json` 반영용)

오케스트레이터가 `src/locales/ko.json`에 추가할 수 있도록 추출된 키 목록입니다:
```json
{
  "쿠폰 코드 입력": "쿠폰 코드 입력",
  "쿠폰 코드를 입력해 주세요.": "쿠폰 코드를 입력해 주세요.",
  "유효하지 않거나 적용할 수 없는 쿠폰입니다.": "유효하지 않거나 적용할 수 없는 쿠폰입니다.",
  "쿠폰 확인 중 오류가 발생했습니다.": "쿠폰 확인 중 오류가 발생했습니다.",
  "쿠폰 할인 적용": "쿠폰 할인 적용",
  "쿠폰 제거": "쿠폰 제거",
  "할인 쿠폰": "할인 쿠폰",
  "쿠폰 적용": "쿠폰 적용",
  "쿠폰이 성공적으로 적용되었습니다.": "쿠폰이 성공적으로 적용되었습니다.",
  "쿠폰이 해제되었습니다.": "쿠폰이 해제되었습니다.",
  "쿠폰 할인": "쿠폰 할인"
}
```

---

## 6. Firestore 규칙 및 인덱스 제안 목록

- **규칙 제안 (`firestore.rules`)**:
  - `Coupons/{code}`: 관리자 읽기/쓰기 허용, 인증된 일반 사용자 읽기 허용(쿠폰 유효성 검증용, 쓰기 금지).
  - `CouponRedemptions/{redemptionId}`: 관리자 읽기/쓰기 허용, 일반 사용자 본인 `company_code` 매칭 시 읽기 허용, 쓰기는 서버 Admin SDK 트랜잭션을 통해서만 허용.
- **인덱스 제안 (`firestore.indexes.json`)**:
  - `CouponRedemptions`: `coupon_code` (ASC) + `company_code` (ASC) + `status` (ASC)
  - `CouponRedemptions`: `company_code` (ASC) + `redeemed_at` (DESC)
  - `Coupons`: `created_at` (DESC)
