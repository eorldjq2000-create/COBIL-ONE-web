# FLOW — 모듈별 좌석·직원 배정·추가 구매

> C4 Level 3 (Component) — 좌석 판정·배정·구매·관리자 조정 흐름. 화면 번호(W1~W6)는 WIREFRAME.md 와 맞춘다. 서버 호출·필드는 SPEC §2~§3.

## 1. 한 함수, 네 입구

```
SystemConfig/Pricing ─┐                                     ┌ 서버 모듈 게이트 verifyUser (lib/api-auth.ts:172-173)
Companies/{cc}        ├─> seatTable() / canUseModule()  ────┼ 화면 게이트 hasModuleForUser·SubscriptionGuard·사이드바
 (activeModules·status│   lib/billing/seatPolicy.ts         ├ 배정 API POST /api/companies/staff-modules
  moduleSeats·시작 표식)                                     ├ 가입·초대 4곳(register-staff·join·import·reissue)의 상한
Users(company_code) ──┤   tally() = 비탈퇴 Users.moduleAccess  └ GET /api/company/seat-status → 직원 관리·결제 화면
StaffInvites(PENDING)─┘          + 유효 초대.module_access
관리자앱 = 같은 공식의 복사본 + 같은 골든 표 (코드 공유 금지)
```

## 2. 판정 (모든 요청)

```
요청 → verifyUser(토큰·MFA·승인 상태) → 경로→모듈 표(modulesForApiPath) → EXEMPT 면 통과
 └ checkUserModules(회사, 모듈들, userData)
    ├ 회사 구독 판정(checkCompanyModules 재사용) 실패 → 403 MODULE_NOT_SUBSCRIBED
    ├ role ∈ {master, admin} → 통과(대표·플랫폼 admin 예외)
    ├ enforceAssignment(= ACTIVE && seat_assignment_started_at) 아님 → 통과(호환·체험·만료는 기존 게이트 몫)
    └ 모듈 m ∈ Users.moduleAccess 아님 → 403 MODULE_NOT_ASSIGNED  (여러 모듈 중 하나만 맞아도 통과 — 기존 '|' 의미 유지)
화면: 사이드바 항목 잠금 + SubscriptionGuard → "대표에게 모듈 배정을 요청하세요" 안내(W5)
```

## 3. 직원 모듈 배정 (직원 관리, 대표)

```
설정 > 직원 관리 → StaffTable (W1): 모듈 열 + 모듈별 "남은 좌석" 머리글  ← GET seat-status
 ├ 체크 변경 → [배정 저장] → POST /api/companies/staff-modules {assignments:[{uid,moduleAccess}]}
 │   ├ 409 MODULE_SEAT_LIMIT{module} → 해당 모듈 머리글 빨강·토스트 "영업 좌석이 가득 찼습니다. 추가 구매" [결제로]
 │   ├ 400 MODULE_NOT_SUBSCRIBED → 미구독 모듈 열은 회색(체크 불가)
 │   └ 200 → 직원 목록 새로고침, 남은 좌석 갱신
 ├ 호환 회사 첫 저장(표식 없음) → 화면은 항상 "전체 격자"를 보냄, 안내 모달: "저장하면 모듈별 좌석 한도가 적용됩니다"(W1 하단)
 └ 대표 행: 본인 체크박스(업무 모듈 사용 시 좌석 사용). 결제·회사 설정만 쓰면 전부 해제
승인(approve-staff)·가입 직후 신규 직원: moduleAccess=[] → 배정 전까지 모듈 화면 잠김, 직원 관리에 "배정 필요" 배지
revoke·탈퇴·leave: 배정 갱신 없음 — 다음 집계에서 좌석 자동 반환
```

## 4. 초대와 좌석 예약

```
직원 초대 가져오기 (StaffInviteImportModal) 단계 1: 엑셀 선택 + "배정할 모듈" 체크(필수, W2)
 ├ 미리보기 POST import mode=preview: 모듈별 assigned+pending+adding vs capacity 표시(부족 모듈 강조)
 └ 확정: 한 트랜잭션에서 재검사 → 초대 문서에 module_access 기록 + invite_quota_rev 증가(동시 2건 중 1건만)
초대 수락(register-staff 초대코드): 예약돼 있으므로 검사 없이 Users.moduleAccess ← module_access, 초대는 ACCEPTED 로 pending 에서 빠짐(합계 불변)
재발급(reissue, 만료 초대): 그 초대의 module_access 모듈만 재검사
일반 가입·join: joinCap 만 본다(초과 403 LIMIT_EXCEEDED, 만료면 reason SUBSCRIPTION_EXPIRED). 모듈은 가입 후 대표가 배정
```

## 5. 추가 인원 구매 (설정 > 결제, 모듈별)

```
settings/billing → SubscriptionModuleTab (W3): 모듈 카드마다 "추가 인원" 입력 (모듈을 선택했을 때만 활성)
 ├ 마운트: GET seat-status → 모듈별 포함·구매·보너스·배정·단가(canBuy=단가>0)·최소 추가 수
 ├ 입력 n(모듈별 0~500, 최소 = max(0, assigned+pending − included − bonus)). 단가 0 모듈은 입력 숨김
 └ [결제하기] (useBillingPaymentActions.ts:54)
    ├ finalPrice=0 → POST pay-with-credits {selectedModules, extraSeats, idempotencyKey}
    └ 그 외 → POST prepare-subscription (Idempotency-Key = 화면을 연 순간의 UUID, 결제 끝까지 고정)
        ├ 400 EXTRA_SEATS_INVALID / 409 EXTRA_SEATS_NOT_FOR_SALE{module} → 토스트, 입력 보정
        ├ 409 SEAT_BELOW_ASSIGNED{module,requiredExtra} → 해당 모듈 입력을 최소값으로 자동 보정 + 경고줄
        ├ 409 IDEMPOTENCY_KEY_REUSED → 새 키로 다시 시도 안내
        └ 200 {paymentId, amount} → 화면 합계와 비교(useBillingPaymentActions.ts:105) → requestCardPayment(:110) → verify(:121)
```
줄이기: 다음 결제 때 모듈별 n 을 낮춘다(중도 환불 없음). 하한은 위 최소 추가 수. 모듈 선택 해제도 같은 검사를 받는다.

## 6. 결제 확정 — 3경로가 한 함수로 (planType 경합 제거)

```
prepare-subscription ─ PendingPayments{planType:CUSTOM_MODULES, selectedModules, extra_seats, seat_unit_prices, amount, amount_source:server}
   ├─ 브라우저 verify ─────┐
   ├─ 포트원 웹훅 ─────────┼─> applySubscriptionPayment(tx): PendingPayments.status 확인(SUCCESS 면 'Already processed' 종료)
   └─ pay-with-credits ────┘     ├ planType=CUSTOM_MODULES, status=ACTIVE, 만료일(KST), activeModules 교체
                                 ├ moduleSeats.{m}.extra/extraUnitPrice/pricingVersion 필드 경로 대입 (bonus 불변)
                                 └ maxStaff 쓰지 않음
먼저 끝난 쪽이 이기고 나머지는 종료 → 어느 쪽이 이겨도 같은 상태. 현재는 웹훅이 이기면 COMPANY_5(paymentProcessor.ts:72-75), verify 가 이기면 maxStaff=5(verify:137)
```

## 7. 관리자앱

```
설정 > 가격 (AdminSeatPricingSection): 모듈별 포함 인원·추가 단가 → POST /api/admin/pricing (superAdmin)
 └ 저장 전: "새 포함 인원 < 현재 배정인 회사 N곳" 경고(W6, 읽기 전용). 캐시가 없어 저장 즉시 반영, 초과 모듈은 신규 배정만 막힘
회사 > 구독 조정 (SubscriptionAdjustModal, W4): 활성 모듈 행마다 포함(읽기)·구매 extra(수기)·보너스 입력
 └ 저장 → update-subscription 이 moduleSeats 를 필드 경로로 대입 + logAdminAction 전/후 기록. activeModules 교체와 독립, Users 전파·maxUsers 3필드 없음
users/page.tsx 편입: 복사 공식의 joinCap 으로 "한도 도달" 판정 (현행 maxStaff 대체)
```

## 8. 배포 순서

1. `seatPolicy`·`loadSeatState`·`seat-status` 추가(읽기 전용, 기존 동작 불변) → 골든 표 양쪽 통과. 2. 배정 API·직원 관리 화면·초대 모듈 지정(호환 모드라 기존 회사 영향 0).
3. 게이트 `checkUserModules`·화면 가드(표식 있는 회사만 강제). 4. 결제 3경로·`prepare-subscription`·결제 화면. 5. 관리자앱(경고 → 구독 조정).
6. 가입 4곳을 `joinCap` 으로 교체하고 `useCompanyLimitCheck` 잠금 폐기, `getPlanLimits.maxStaff` 삭제. 7. 배포 전 점검표: 회사별 "호환 모드 직원 수 > 새 모듈 정원"(ACTIVE 4곳 포함) 사장님 확인(Q7) 후 사장님 테스트 결제 1회(Q6).
