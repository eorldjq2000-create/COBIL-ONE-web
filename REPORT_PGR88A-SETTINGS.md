# REPORT_PGR88A-SETTINGS

## 1. 작업 개요
- **작업명**: PGR88A-SETTINGS 결제 확장 플래그·좌석 단가 운영자 설정 + v2 쿠폰 요청 제한
- **브랜치**: `rebuild/pgr88a-settings`
- **목적**: 운영자가 관리자 앱에서 v2 결제 확장 플래그(`billing.checkout_extended`, 참/거짓)와 추가 좌석 단가(`billing.extra_seat_price`, 정수 1~10,000,000)를 감사 기록과 함께 켜고 끌 수 있게 하고, v2 견적·결제 준비에서 쿠폰 코드를 넣은 요청에 사용자별 분당 10회 제한 적용.

---

## 2. §0 선행 실패 검증 (TDD Red)
구현 전 `tests/pg/pgr88a_settings_ratelimit.test.ts`를 선행 작성하고 실행하여 13개 중 11개 실패를 확인했습니다:

```
 RUN  v4.1.12 A:/lanes/pgr88a-settings

 ❯ tests/pg/pgr88a_settings_ratelimit.test.ts (13 tests | 11 failed)
     × A1 운영자가 결제 확장 플래그를 켜고 끈다 (INVALID_REQUEST)
     × A2 플래그에 숫자·문자열은 거부 (expected null to be false)
     × A3 추가 좌석 단가는 정수 1~10,000,000 (INVALID_REQUEST)
     × A5 설정할 때마다 감사 기록이 남는다 (INVALID_REQUEST)
     × A6 관리자 라우트로 플래그와 단가를 설정하고 조회 (expected 400 to be 200)
     × B1 운영자가 켠 플래그로 쿠폰 견적이 열린다 (expected 400 to be 200)
     × B2 쿠폰 견적은 사용자별 분당 10회, 11번째는 429 (CHECKOUT_FIELD_NOT_ENABLED)
     × B3 쿠폰 없는 견적은 제한하지 않는다 (CHECKOUT_FIELD_NOT_ENABLED)
     × B4 제한에 걸린 결제 준비는 결제 행을 만들지 않는다 (CHECKOUT_FIELD_NOT_ENABLED)
     × B5 성공해 캐시된 멱등키 재요청은 횟수를 쓰지 않는다 (expected 400 to be 200)
     × B6 실패한 요청은 같은 키로 다시 보내도 횟수를 쓴다 (CHECKOUT_FIELD_NOT_ENABLED)
     ✓ A4 기존 숫자 키에 불리언은 거부
     ✓ A7 관리자 라우트 본문 형 검사
```

---

## 3. 시험 이름별 결과 (TDD Green)

### 3-1. `tests/pg/pgr88a_settings_ratelimit.test.ts` (13/13 통과)
| 시험 ID | 시험명 | 결과 |
|---|---|---|
| A1 | 운영자가 결제 확장 플래그를 켜고 끈다 | PASS |
| A2 | 플래그에 숫자·문자열은 거부 | PASS |
| A3 | 추가 좌석 단가는 정수 1~10,000,000 | PASS |
| A4 | 기존 숫자 키에 불리언은 거부 | PASS |
| A5 | 설정할 때마다 감사 기록이 남는다 | PASS |
| A6 | 관리자 라우트로 플래그와 단가를 설정하고 조회 | PASS |
| A7 | 관리자 라우트 본문 형 검사 | PASS |
| B1 | 운영자가 켠 플래그로 쿠폰 견적이 열린다 | PASS |
| B2 | 쿠폰 견적은 사용자별 분당 10회, 11번째는 429 | PASS |
| B3 | 쿠폰 없는 견적은 제한하지 않는다 | PASS |
| B4 | 제한에 걸린 결제 준비는 결제 행을 만들지 않는다 | PASS |
| B5 | 성공해 캐시된 멱등키 재요청은 횟수를 쓰지 않는다 | PASS |
| B6 | 실패한 요청은 같은 키로 다시 보내도 횟수를 쓴다 | PASS |

### 3-2. 전체 연관 테스트 스위트 (8개 파일 92/92 통과)
- `tests/pg/pgr88a_settings_ratelimit.test.ts`: 13 passed
- `tests/pg/pgr60_platform_setting.test.ts`: 13 passed
- `tests/pg/pgr64_billing_settings.test.ts`: 10 passed
- `tests/pg/pgr82_quote_extended.test.ts`: 17 passed
- `tests/pg/w4_b_quote.test.ts`: 9 passed
- `tests/pg/w4_bs1_payment.test.ts`: 11 passed
- `tests/pg/pgr64_module_quote.test.ts`: 8 passed
- `tests/pg/pgr65a_module_purchase.test.ts`: 11 passed

---

## 4. 수정한 파일 목록 및 줄 수 (`owns` 범위 일치)

| 파일 경로 | 줄 수 | 설명 |
|---|---|---|
| `db/migrations/0067_platform_setting_flags.sql` | 83 | `app.operator_set_platform_setting` 재정의 (불리언 플래그 및 좌석단가 추가) |
| `apps/admin/src/server/platformSettings.ts` | 83 | `PLATFORM_FLAG_DEFAULTS`, `extra_seat_price` 추가 및 flags/settings 반환 |
| `apps/admin/src/app/api/v2/operator/platform-settings/route.ts` | 70 | `putBodySchema` boolean union 확장 및 range 검사 분기 |
| `src/server/billing/coupons/couponRateLimit.ts` | 28 | `assertCouponRateLimit` 구현 (사용자별 분당 10회, 플래그 비활성화 시 소모 방지) |
| `src/app/api/v2/billing/quote/route.ts` | 14 | 견적 핸들러에 `assertCouponRateLimit` 적용 |
| `src/app/api/v2/billing/payments/prepare/route.ts` | 16 | 결제 준비 핸들러에 `assertCouponRateLimit` 적용 |
| `tests/pg/pgr88a_settings_ratelimit.test.ts` | 348 | PGR88A 설정/레이트리밋 종합 테스트 스위트 |
| `REPORT_PGR88A-SETTINGS.md` | - | 본 보고서 |

모든 신규/수정 파일은 200줄 기준선(Line Guard)을 완벽히 준수했습니다.

---

## 5. Verify 검증 꼬리 (Exit 0)

```
> my-db@1.0.0 typecheck:strict
> tsc --noEmit -p tsconfig.strict.json

 RUN  v4.1.12 A:/lanes/pgr88a-settings
 Test Files  2 passed (2)
      Tests  10 passed (10)
   Duration  499ms

 RUN  v4.1.12 A:/lanes/pgr88a-settings
 Test Files  8 passed (8)
      Tests  92 passed (92)
   Duration  31.73s

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Firebase Ratchet] PASS: Firebase import 파일 수 833개 (기준선: 902개)
[Firebase Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 833 < 기준선 902

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

---

## 6. 남은 막음 표 (Pending / Blockers)

| 항목 | 위치 | 사유 및 대기 기능 |
|---|---|---|
| 관리자 화면 UI 토글 및 단가 입력 컴포넌트 | `apps/admin/src/components/settings/` | PGR88B 화면 전환 작업에서 구현 예정 (백엔드 API 및 마이그레이션은 PGR88A 완료) |
| 옛 Firestore 쿠폰 제한 키와의 이원화 | `src/lib/billing/coupons/couponErrorNormalize.ts` (`portone_coupon_limit_`) vs `v2_coupon_limit_` | 구 경로와 v2 경로 전환 과도기 동안 경로별로 각각 10회 제한 독립 운용 |
