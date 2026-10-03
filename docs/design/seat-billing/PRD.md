# PRD — 모듈별 포함 인원(좌석)과 추가 구매

> 설계 폴더: `docs/design/seat-billing/` (PRD · SPEC · FLOW · WIREFRAME). 코드 근거는 `파일:행`(MY-DB 는 `src/` 기준, 관리자앱은 `admin:` 접두, 2026-10-03 조사). 코드 수정 없음 — 문서만.
> 판정 기준(사장님 취지, 2026-10-02): **모듈마다 기본 포함 인원이 있고, 초과 인원은 회사가 모듈별로 추가 구매한다.** 초기 가격은 관리자앱 설정값. 기존 고객 없음(ACTIVE 4곳은 사장님 회사), 체험 연장 없음. 확정 근거: `_debate_modules/13_모듈판정표_브리프.md:9`, `R9_claude.md:18-27`, `15_판정표_확정.md`(좌석 저장·대표 좌석·묶음 할인·단가 스냅샷).
> 대상 산출물: `lib/billing/seatPolicy.ts`, 직원 모듈 배정 API·화면, 서버 모듈 게이트의 직원 판정, 결제 화면의 모듈별 추가 인원, 관리자앱 구독 조정 모달.

## 1. 문제

관리자앱은 모듈별 "포함 인원"·"추가 1인 가격"을 이미 저장한다(`admin: app/api/admin/pricing/route.ts:35-55`, 기본값 5·0 `admin: hooks/useSeatPricing.ts:33,54-59`). **고객앱은 한 줄도 읽지 않고, 인원 개념이 회사 단일 숫자뿐이다.** 정원 기준이 3갈래다.

| 쓰는 곳 | 기준 | 근거 |
|---|---|---|
| 가입·초대 서버 4곳 | `getPlanLimits(company)` — 모듈형 `5+활성×5+extraStaffSlots`, 체험이면 50 | `lib/planLimits.ts:27-34,98-105`, `register-staff/route.ts:111`, `join/route.ts:62`, `staff-invites/import/route.ts:90`, `[id]/reissue/route.ts:84` |
| 화면 잠금 | 회사 `maxStaff`(없으면 1, FREE 면 1) 초과 시 직급 하위 잠금 | `hooks/useCompanyLimitCheck.ts:20-25`, `components/MainLayout.tsx:58,75` |
| 관리자앱 | `maxUsers‖maxStaff‖staffLimit‖5` | `admin: CompaniesTable.tsx:156`, `users/page.tsx:50-55`, `SubscriptionAdjustModal.tsx:73` |

결과: (1) 체험 회사 버그 — `register-master` 가 `planType:'FREE'·maxStaff:1` 로 만들어(`:70,73`) 서버는 50명을 받는데 화면은 2번째 직원부터 잠근다. (2) 유료 결제 뒤에도 `maxStaff = selectedPlan||5`(`portone/verify/route.ts:137`). (3) 추가 인원 구매 화면·API 가 없고 `extraStaffSlots` 쓰기는 0건, 클라이언트 `AppUser` 에는 그 필드가 안 실린다(`contexts/auth/buildAppUser.ts:116`). (4) `currentStaffCount` 카운터는 revoke(`staff-update:68-81`)·탈퇴(`withdraw:47-55`)가 줄이지 않고 관리자앱 편입이 늘리지 않아 부푼다. (5) **직원이 어느 모듈을 쓰는지 기록이 없어** 모듈별 인원 과금이 불가능하다 — 서버 모듈 게이트는 회사 구독만 본다(`lib/api-auth.ts:172-173`).

## 2. 사용자

| 사용자 | 하는 일 |
|---|---|
| 대표(master) | 직원 관리에서 직원별로 쓸 모듈을 체크, 모듈별 남은 좌석 확인, 결제 화면에서 모듈별 추가 인원 구매. 업무 모듈을 쓰면 본인도 좌석 사용 |
| 직원 | 배정된 모듈만 열린다. 미배정 모듈은 "대표에게 배정 요청" 안내 |
| 코빌 운영자(관리자앱) | 모듈별 포함 인원·추가 단가 설정, 회사·모듈별 추가·보너스 좌석 조정(계좌이체·무상) |

## 3. 목표

1. **모듈별 좌석**: 모듈 m 의 정원 = 포함(`seatIncluded*`) + 구매 `extra` + 보너스 `bonus`. 모듈마다 따로 센다.
2. **직원 모듈 배정**: `Users.moduleAccess`. 판정(화면·서버) = 회사가 그 모듈을 구독 **그리고** 직원 배정에 포함(대표·플랫폼 admin 은 판정 예외). 배정 수 ≤ 정원을 서버가 배정 시점에 강제.
3. **초대 때 모듈 지정**: 대기 초대도 해당 모듈 좌석을 예약한다.
4. **구매**: 결제에 `extraSeats:{모듈:n}` 합산. 금액 = 모듈 합(묶음 할인은 모듈 기본료에만) + Σ n×`seatPrice`. 단가·가격 버전 스냅샷. 서버가 재계산, 멱등.
5. **카운터 폐기·쿼리 집계**, 결제 개통 함수 통일(planType 경합 제거).

## 4. 범위 밖 (v1)

- 월 중 즉시 추가의 일할 계산 단독 결제(→ Q3). 환불·중도 해지(기존 "환불 불가" 동의 유지 `useBillingPaymentActions.ts:60-62`). 체험 연장(없음).
- 정기 빌링키 자동갱신 변경 — UI 는 `subscribe`/`upgrade` 호출 0건, `maxStaff` 쓰기만 걷어낸다.
- 모듈 판정 표·판매 구조(MT-1~3, `15_판정표_확정.md`) — 이 문서는 좌석만. 직원 **보기 권한**(`custom_permissions.canView*`, `edit-modal/ModulesPermTab.tsx:10-20`)은 그대로 두며 좌석(구독 판정)과 별개로 둘 다 통과해야 한다.
- 대표 계정 공유 방지는 "업무 모듈 사용 = 좌석 사용" 표시로만(게이트 예외는 확정 사항).

## 5. 성공 기준

- 영업(포함 5, 추가 3)·회계(포함 5) 구독: 영업 8석·회계 5석. 영업 9번째 배정은 409 `MODULE_SEAT_LIMIT`, 회계 배정은 영향 없음.
- 직원 A 에게 영업만 배정 → A 의 회계 화면·`/api/finance/*` 는 403 `MODULE_NOT_ASSIGNED`, 대표는 통과.
- 대기 초대(영업 지정) 2건이면 영업 남은 좌석이 2 줄고, 초대 수락 후 배정으로 이행해도 합계 불변.
- 추가 인원 결제를 웹훅·verify 가 동시에 처리해도 `moduleSeats.sales.extra=3`, planType `CUSTOM_MODULES` 하나로 수렴. 위조 금액·음수·1.5 는 400/409 이며 쓰기 0.
- revoke/탈퇴 즉시 좌석이 반환된다(카운터 없이). 가격 문서의 포함 인원 변경은 다음 판정부터 반영(캐시 없음).

## 6. 결정 카드

- **결정**: ① 좌석은 `Companies.moduleSeats.{id}={extra,extraUnitPrice,pricingVersion,bonus?}` 로 `activeModules` 와 **분리** 저장. ② 직원 `Users.moduleAccess`, 초대 `StaffInvites.module_access`. ③ 배정 수는 **쿼리 집계**(회사 Users+유효 초대를 한 트랜잭션에서 읽어 모듈별 합산), 직렬화는 회사 문서 `invite_quota_rev` 증가. ④ `seat_limit` 캐시·`currentStaffCount`·`maxStaff` 저장값 폐기, 가입 차단 상한은 계산값 `joinCap`. ⑤ 기존 회사는 `seat_assignment_started_at` 이 없으면 "구독 모듈 전부 배정"으로 간주, 첫 배정 저장(전체 격자)부터 강제. ⑥ 결제 개통은 `applySubscriptionPayment` 한 함수. ⑦ 정원 초과 직급 잠금(`useCompanyLimitCheck`)은 폐기 — 모듈 게이트가 대신한다.
- **이유**: (a) 결제 개통이 `activeModules` 를 통째로 덮어써(`verify:134-145`, `update-subscription:68`) 같은 문서 안에 좌석을 두면 유실 → 분리. (b) 카운터는 4경로에서 어긋난 실증이 있고 모듈별 카운터 8개는 revoke·탈퇴·편입·초대 만료마다 갱신해야 해 더 취약. 집계는 한 번 읽기 N≤수십 건, 배정은 드문 조작이라 비용 무시 가능. `array-contains`+회사 복합 인덱스를 피하려 전수 읽기 후 메모리 집계. (c) 직급 잠금은 모듈 배정과 이중 규칙이고 "누가 잠기는가"가 모듈과 무관해 부당. 초과는 신규 배정·결제 시점에 막는다(`SEAT_BELOW_ASSIGNED`). (d) 저장된 `maxStaff` 는 낡으므로 계산값으로 대체 — 의도(가입 차단용·넉넉히·과금 아님)는 유지.
- **제약**: 규칙 변경 없이 동작 — `Users` 자기 수정은 `dashboard_widgets·email` 만 허용(`firestore.rules:394-397`)이라 `moduleAccess` 위조 불가, `Companies/**` 쓰기 거부(`:5-9`), 가격 문서는 로그인 사용자 읽기 가능(`:38-43`). 두 앱 코드 공유 금지 → 관리자앱은 공식 복사 + 같은 골든 표. KST. 파일 200줄 이내. 결제 개통·테스트 결제는 사장님 1회. **잔존 위험**: 대표는 게이트 예외라 미배정 모듈도 열 수 있다(확정 사항) — 우회는 표시·감사로만 억제.
- **다음 확인**: §7.

## 7. 사장님 결정 필요 (선택지·추천)

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q1 | 체험 14일 | A. 현행: 회사 인원 50, 배정 강제 없음 / B. 판매 모듈 6개의 포함 인원 합(초기 30)이 가입 상한, 배정 강제 없음 / C. B + 체험에도 모듈 배정·좌석 강제(실제와 동일) | **B** — 체험 뒤 충격이 작고 신규 설정 없음. C 는 체험 마찰이 큼 |
| Q3 | 월 중 좌석 추가 | A. 월 결제 때 합산, 결제하면 기간이 오늘부터 새로 시작(현행 모듈 결제와 동일) / B. 남은 일수 비례 단독 결제 | v1 **A**, 요구가 나오면 B(v1.1). A 는 중간 결제 시 남은 기간을 잃는다 |
| Q4 | 만료·체험 종료 후 | A. 신규 가입·초대만 막고 기존 직원 유지(모듈 접근은 기존 게이트가 차단) / B. 즉시 전원 제한 | **A** |
| Q5 | 초기 가격값 | 모듈별 포함 인원·추가 단가를 관리자앱에 입력(기본 5·0 이면 구매 UI 가 숨겨짐) | 출시 전 사장님이 값 입력 필수 |
| Q6 | 결제 개통 | 포트원 테스트 결제 1회(모듈별 추가 인원 포함 금액) | 사장님 1회 |
| Q7 | 기존 ACTIVE 4곳 | 배포 전 "모듈별 현재 배정(=전부 배정) > 새 정원" 점검표 확인 | 사장님 회사 — `bonus` 부여 또는 첫 배정 저장으로 정리 |

추가 인원 단가 방식은 확정되어 질문에서 제외(모듈별 `seatPrice`). 경쟁 제품 가격 비교는 조사하지 않았다.
