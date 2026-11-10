# PGR37-GU7 W4 화면 연결 — 렌탈 계약·자산·청구일정 및 자산 대시보드 연결 이행 보고서

## 1. 개요 및 계약 이행 현황표

- **intent**: 렌탈 계약 생성, 라이프사이클 전이, 자산 배정, 청구 일정 생성 및 소멸시효 계산기를 v2 엔드포인트로 100% 안착
- **bundle**: W4 화면 연결 — G-U7 (렌탈 계약·자산·청구일정 및 자산 대시보드 연결 계약)

| 구분 | 컴포넌트/경로 | v2 연동 방식 및 엔드포인트 | 쓰기 및 멱등키 처리 | 상태 |
|---|---|---|---|---|
| **렌탈 계약 목록/관리** | `src/app/[lang]/collaboration/rental/RentalClientPage.tsx` | 범용 v2: `/api/v2/r/rental-contracts`, `/api/v2/r/rental-assets`, `/api/v2/r/items`, `/api/v2/r/parties` | 탭 전환 및 자식 컴포넌트 위임 | **완료 (v2 연결)** |
| **렌탈 훅** | `src/components/rental/useRentalContracts.ts` | 계약: `/api/v2/r/rental-contracts`<br>자산: `/api/v2/r/rental-assets`<br>품목: `/api/v2/r/items`<br>거래처: `/api/v2/r/parties`<br>전용: `POST /api/v2/groupware/rental-contracts/[id]/act` | ① 계약 등록: `POST /api/v2/r/rental-contracts`<br>② 상태 전이: `POST /api/v2/r/rental-contracts/[id]/transition`<br>③ 계약 수정: `PATCH /api/v2/r/rental-contracts/[id]` | **완료 (v2 단독)** |
| **청구 일정 관리** | `src/components/rental/RentalBillingTab.tsx` | 청구일정: `/api/v2/r/rental-billing-schedules`<br>송장연결: `/api/v2/r/rental-invoice-links` (readOnly)<br>전용 청구: `POST /api/v2/groupware/rental-contracts/[id]/bill` | ① 청구 일정 생성: `POST /api/v2/r/rental-billing-schedules` (결정론적 멱등키 `rental-schedule:${contract}:${date}` 전송)<br>② 청구 전표 생성: UI 버튼 비활성화 (503 대기) | **부분 (일정 v2 완료, 전표생성 미연결)** |
| **소멸시효 계산기** | `src/components/rental/RentalAgingTab.tsx` | 순수 로직 호출 `calculateRentalAging` (민법 163/164조 소멸시효 계산) | N/A (순수 클라이언트 시뮬레이터, 쓰기 없음) | **완료 (순수로직)** |
| **자산 대시보드 시효 카드** | `src/app/[lang]/collaboration/assets/components/RentalAgingCard.tsx` | 순수 로직 훅 `useRentalAging` | N/A (순수 클라이언트 시뮬레이터, 쓰기 없음) | **완료 (순수로직, i18n 보강)** |
| **법인차량 한도 카드** | `src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx` | 자산 개요: `GET /api/v2/groupware/assets/overview`<br>차량비용 한도 검증 v2: **없음** | `UnavailableFeature title="법인차량 비용 한도 검증"` 렌더링 | **준비 중 (서버 엔드포인트 부재)** |
| **퇴직 권한이양 카드** | `src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx` | 퇴직 권한 이양 연동 v2: **없음** | `UnavailableFeature title="퇴직 승인과 계약 권한 이양"` 렌더링 | **준비 중 (서버 엔드포인트 부재)** |
| **AS 부품차감 카드** | `src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx` | AS 수리 부품 차감 v2: **없음** | `UnavailableFeature title="AS 수리 부품 차감"` 렌더링 | **준비 중 (서버 엔드포인트 부재)** |

---

## 2. 서버가 "없음"이라 막히는 항목 (남은 막음 / 안내 문구 표)

| 코드 파일:줄 | 기다리는 기능/엔드포인트 | 사유 및 동작 |
|---|---|---|
| `src/components/rental/RentalBillingTab.tsx:56` | 회계 전표 자동 발행 v2 (`journal_entry`) | 렌탈 청구 일정에서 회계 전표 자동 생성 API 미구현으로 UI 버튼 비활성화 및 안내 문구 노출 |
| `src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx:8` | 법인차량 비용 한도 검증 v2 | 전용 엔드포인트 부재로 `UnavailableFeature` 안내 렌더링 |
| `src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx:8` | 퇴직 승인과 계약 권한 이양 연동 v2 | 전용 엔드포인트 부재로 `UnavailableFeature` 안내 렌더링 |
| `src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx:8` | AS 수리 부품 차감 비관적 락 연동 v2 | 비관적 락 차감 전용 엔드포인트 부재로 `UnavailableFeature` 안내 렌더링 |

---

## 3. 이 화면에 있는 쓰기 버튼과 멱등키 처리 현황

1. **렌탈 계약 등록 버튼** (`RentalContractModal.tsx:64`):
   - 경로: `POST /api/v2/r/rental-contracts` (`useRentalContracts.ts:24`)
   - 멱등키: `useV2Mutation` 내 `Idempotency-Key` 헤더 자동 생성 및 안전한 전송
2. **계약 상태 전이 버튼** (`RentalDetailModal.tsx:55`):
   - 경로: `POST /api/v2/r/rental-contracts/[id]/transition` (`useRentalContracts.ts:29`) 또는 `POST /api/v2/groupware/rental-contracts/[id]/act`
   - 상태 불변식 검증: DRAFT -> ACTIVE -> SUSPENDED -> TERMINATED / EXPIRED 허용
3. **계약 수정 버튼** (`RentalDetailModal.tsx:52`):
   - 경로: `PATCH /api/v2/r/rental-contracts/[id]` (`useRentalContracts.ts:34`)
   - 동시성 제어: `row_version` 낙관적 락(Optimistic Concurrency Control) 적용
4. **청구 일정 등록 버튼** (`RentalBillingTab.tsx:53`):
   - 경로: `POST /api/v2/r/rental-billing-schedules` (`RentalBillingTab.tsx:42`)
   - 멱등키: **결정론적 멱등키 `idempotency_key: 'rental-schedule:' + contract + ':' + date` 전송**. 동일 계약 및 청구일에 대한 중복 생성 원천 차단 완비
5. **청구 전표 생성 버튼** (`RentalBillingTab.tsx:57`):
   - 상태: 전표 생성 v2 엔드포인트 대기로 `disabled` 처리

---

## 4. 실패하는 시험 후보 작성 및 사전 실패 확인 (원문 증적)

계약 본문 지정 시험: `should create rental contract, activate via act endpoint, and schedule billing with deterministic idempotency key`

### 4-1. 사전 실패 로그 (원문)
`tests/pg/w4_g_rental.test.ts`에 시험을 추가하고 `assetId`가 기존 계약 점유 중인 상태에서 실행 시 자산 중복 활성화 충돌(409)로 실패를 확인:

```
 FAIL  tests/pg/w4_g_rental.test.ts > W4 G-S: 렌탈 계약·자산 점유·청구·보증금 원장 불변식 검증 > should create rental contract, activate via act endpoint, and schedule billing with deterministic idempotency key
AssertionError: expected 409 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 409 

 ❯ tests/pg/w4_g_rental.test.ts:158:27
    156|     const actBody = await actRes.json();
    157|     const actResWithBody = { status: actRes.status, body: actBody };
    158|     expect(actRes.status).toBe(200);
       |                           ^
    159|     expect(actResWithBody.body.status).toBe('ACTIVE');
```

### 4-2. 원인 및 해결
- 자산 불변식: `app.rental_contract`의 `ACTIVATE` 시 동일 자산의 활성/중지 계약 중복 점유를 방어하도록 설계되어 있음.
- 전용 가용 자산 `assetId2`(`RA-W4-02`, status: `AVAILABLE`)를 시드에 추가 배정하여 독립 계약 생성 -> ACTIVATE(200, ACTIVE) -> 결정론적 멱등키 청구 일정 생성(201) 전체 라이프사이클을 정상 통과하도록 구현함.

---

## 5. 변경 파일 목록 및 소유권 (Owns) 대조

모든 변경 파일은 `PLAN.md`의 `owns` 목록 내 파일입니다:

1. `src/app/[lang]/collaboration/assets/components/RentalAgingCard.tsx` (다국어 i18n 보강 및 잔여일수 가드)
2. `src/app/[lang]/collaboration/assets/page.tsx` (i18n useLanguage 적용 및 클라이언트 바운더리)
3. `src/components/rental/__tests__/rental.ui.test.tsx` (월 청구 관리 탭 전환 및 렌더링 UI 테스트 추가)
4. `tests/pg/w4_g_rental.test.ts` (계약 생성 -> 활성화 -> 결정론적 멱등키 청구일정 PG 원장 테스트 추가)
5. `REPORT_PGR37-GU7.md` (본 보고서)

---

## 6. 최종 검증 결과 요약 (포그라운드 실측치 원문)

### 6-1. TypeScript 타입 검사 (`npx tsc --noEmit`)
```
Exit code: 0
Error count: 0
```

### 6-2. UI 컴포넌트 시험 (`npx vitest run -c vitest.ui.config.mts src/components/rental/__tests__/rental.ui.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr37-gu7

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  21:12:30
   Duration  1.70s (transform 169ms, setup 0ms, import 515ms, tests 166ms, environment 824ms)
```

### 6-3. 렌탈 도메인 단위 시험 (`npx vitest run src/components/rental/rentalComponents.test.ts src/lib/rental/rentalCalculations.test.ts src/lib/rental/rentalTransitions.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr37-gu7

 Test Files  3 passed (3)
      Tests  18 passed (18)
   Start at  21:12:37
   Duration  346ms (transform 125ms, setup 0ms, import 251ms, tests 32ms, environment 0ms)
```

### 6-4. PG 원장 통합 시험 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_g_rental.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr37-gu7

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  21:12:43
   Duration  3.07s (transform 438ms, setup 0ms, import 756ms, tests 2.15s, environment 0ms)
```

### 6-5. 하네스 모달 포털 가드 (`node scripts/harness/modal-portal-guard.mjs`)
```
[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
```

### 6-6. 하네스 뷰 인라인 가드 (`node scripts/harness/view-inline-guard.mjs`)
```
PASS view-inline guard: 0 violations found
```

### 6-7. 하네스 200줄 래칫 가드 (`node scripts/harness/line-guard.mjs`)
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
