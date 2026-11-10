---
intent: "PGR37-GU7 — 조사 보고서(ag-inv-gu/REPORT_AG-INV-GU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/collaboration/rental/page.tsx"
  - "src/app/[lang]/collaboration/rental/RentalClientPage.tsx"
  - "src/components/rental/RentalHeader.tsx"
  - "src/components/rental/RentalContractList.tsx"
  - "src/components/rental/RentalContractModal.tsx"
  - "src/components/rental/RentalDetailModal.tsx"
  - "src/components/rental/RentalBillingTab.tsx"
  - "src/components/rental/RentalAgingTab.tsx"
  - "src/components/rental/RentalNumberFormat.ts"
  - "src/components/rental/rentalV2Types.ts"
  - "src/components/rental/useRentalContracts.ts"
  - "src/lib/rental/rentalCalculations.ts"
  - "src/app/[lang]/collaboration/assets/page.tsx"
  - "src/app/[lang]/collaboration/assets/components/RentalAgingCard.tsx"
  - "src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx"
  - "src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx"
  - "src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx"
  - "src/hooks/useRentalAging.ts"
  - "src/components/rental/__tests__/rental.ui.test.tsx"
  - "src/components/rental/rentalComponents.test.ts"
  - "src/lib/rental/rentalCalculations.test.ts"
  - "src/lib/rental/rentalTransitions.test.ts"
  - "tests/pg/w4_g_rental.test.ts"
  - "REPORT_PGR37-GU7.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### [G-U7] 렌탈 계약·자산·청구일정 및 자산 대시보드 연결 계약 (17개 파일)
- **intent**: 렌탈 계약 생성, 라이프사이클 전이, 자산 배정, 청구 일정 생성 및 소멸시효 계산기를 v2 엔드포인트로 100% 안착
- **owns**:
  - `src/app/[lang]/collaboration/rental/page.tsx`
  - `src/app/[lang]/collaboration/rental/RentalClientPage.tsx`
  - `src/components/rental/RentalHeader.tsx`
  - `src/components/rental/RentalContractList.tsx`
  - `src/components/rental/RentalContractModal.tsx`
  - `src/components/rental/RentalDetailModal.tsx`
  - `src/components/rental/RentalBillingTab.tsx`
  - `src/components/rental/RentalAgingTab.tsx`
  - `src/components/rental/RentalNumberFormat.ts`
  - `src/components/rental/rentalV2Types.ts`
  - `src/components/rental/useRentalContracts.ts`
  - `src/lib/rental/rentalCalculations.ts`
  - `src/app/[lang]/collaboration/assets/page.tsx`
  - `src/app/[lang]/collaboration/assets/components/RentalAgingCard.tsx`
  - `src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx`
  - `src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx`
  - `src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx`
  - `src/hooks/useRentalAging.ts`
  - `src/components/rental/__tests__/rental.ui.test.tsx`
  - `src/components/rental/rentalComponents.test.ts`
  - `src/lib/rental/rentalCalculations.test.ts`
  - `src/lib/rental/rentalTransitions.test.ts`
  - `tests/pg/w4_g_rental.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should create rental contract, activate via act endpoint, and schedule billing with deterministic idempotency key`
  - 단언:
    - `expect(createRes.status).toBe(201)` (POST `/api/v2/r/rental-contracts`)
    - `expect(actRes.status).toBe(200)` (POST `/api/v2/groupware/rental-contracts/${contractId}/act` action: ACTIVATE)
    - `expect(actRes.body.status).toBe('ACTIVE')`
    - `expect(billRes.status).toBe(201)` (POST `/api/v2/r/rental-billing-schedules`)
    - `expect(billRes.body.idempotency_key).toBe('rental-schedule:' + contractId + ':2025-01-25')`
- **서버가 "없음"이라 막히는 항목**:
  - 렌탈 청구 일정 -> 회계 전표 자동 발행 v2 부재 (`RentalBillingTab.tsx:56` 안내 문구).
  - 법인차량 비용 한도 검증 및 퇴직 승인 권한 이양 엔드포인트 부재.
  - AS 수리 부품 차감 비관적 락 연동 엔드포인트 부재.
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - 렌탈 계약 등록 버튼 (`RentalContractModal.tsx:55`): `POST /api/v2/r/rental-contracts` (`useRentalContracts.ts:24`).
  - 계약 상태 전이 버튼 (`RentalDetailModal.tsx:48`): `POST /api/v2/r/rental-contracts/[id]/transition` (`useRentalContracts.ts:29`) 또는 `POST /api/v2/groupware/rental-contracts/[id]/act`.
  - 계약 수정 버튼 (`RentalDetailModal.tsx:75`): `PATCH /api/v2/r/rental-contracts/[id]` (`row_version` 낙관적 락, `useRentalContracts.ts:34`).
  - 청구 일정 등록 버튼 (`RentalBillingTab.tsx:53`): `POST /api/v2/r/rental-billing-schedules` 호출 시 **결정론적 멱등키 `idempotency_key: 'rental-schedule:' + contract + ':' + date` 전송 (`RentalBillingTab.tsx:42`)**. 동일 계약/일자 재시도 시 중복 방지 완비.
  - 비활성 버튼: 청구 전표 생성 (`RentalBillingTab.tsx:57`).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/components/rental/__tests__/rental.ui.test.tsx`
  - `src/components/rental/rentalComponents.test.ts`
  - `src/lib/rental/rentalCalculations.test.ts`
  - `src/lib/rental/rentalTransitions.test.ts`
  - `tests/pg/w4_g_rental.test.ts`


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/collaboration/assets` | `src/app/[lang]/collaboration/assets/components/RentalAgingCard.tsx` | 순수 로직 훅 · `useRentalAging` (`src/app/[lang]/collaboration/assets/components/RentalAgingCard.tsx:13`) | N/A (순수 클라이언트 시뮬레이터) | 쓰기 없음 | 완료(순수로직) |
  | `[lang]/collaboration/assets` | `src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx` | 컴포넌트 렌더 · `UnavailableFeature title="법인차량 비용 한도 검증"` (`src/app/[lang]/collaboration/assets/components/VehicleLimitCard.tsx:8`) | 자산 개요: `GET /api/v2/groupware/assets/overview`<br>차량비용 한도 검증 v2: **없음** | 쓰기 없음 | **준비 중** |
  | `[lang]/collaboration/assets` | `src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx` | 컴포넌트 렌더 · `UnavailableFeature title="퇴직 승인과 계약 권한 이양"` (`src/app/[lang]/collaboration/assets/components/ResignationMigrationCard.tsx:8`) | 퇴직 권한 이양 연동 v2: **없음** | 쓰기 없음 | **준비 중** |
  | `[lang]/collaboration/assets` | `src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx` | 컴포넌트 렌더 · `UnavailableFeature title="AS 수리 부품 차감"` (`src/app/[lang]/collaboration/assets/components/AsPartsDeductCard.tsx:8`) | AS 수리 부품 차감 v2: **없음** | 쓰기 없음 | **준비 중** |
  | `[lang]/collaboration/assets` | `src/hooks/useRentalAging.ts` | 순수 클라이언트 일자 연산 (민법 163/164조 소멸시효) (`src/hooks/useRentalAging.ts:22`) | N/A (순수 로직) | 쓰기 없음 | 완료(순수로직) |
  | `[lang]/collaboration/rental` | `src/app/[lang]/collaboration/rental/RentalClientPage.tsx` | 훅 호출 · `useRentalContracts` (`src/app/[lang]/collaboration/rental/RentalClientPage.tsx:15`) | 범용: `/api/v2/r/rental-contracts`, `/api/v2/r/rental-assets`, `/api/v2/r/items`, `/api/v2/r/parties` | 탭 전환 및 자식 컴포넌트 위임 | 완료(v2 연결) |
  | `[lang]/collaboration/rental` | `src/components/rental/useRentalContracts.ts` | v2 훅 호출 · `useV2List('rental-contracts')` (`src/components/rental/useRentalContracts.ts:14`), `useV2List('rental-assets')` (`:15`), `useV2List('items')` (`:16`), `useV2List('parties')` (`:17`), `useV2Realtime` (`:20`), `useV2Mutation` (`:18`) | 계약: `/api/v2/r/rental-contracts`<br>자산: `/api/v2/r/rental-assets`<br>품목: `/api/v2/r/items`<br>거래처: `/api/v2/r/parties`<br>전용: `POST /api/v2/groupware/rental-contracts/[id]/act` | ① 계약 등록: `POST /api/v2/r/rental-contracts` (`:24`)<br>② 상태 전이: `POST /api/v2/r/rental-contracts/[id]/transition` (`:29`)<br>③ 계약 수정: `PATCH /api/v2/r/rental-contracts/[id]` (`:34`) | **완료 (v2 단독)** |
  | `[lang]/collaboration/rental` | `src/components/rental/RentalBillingTab.tsx` | v2 훅 호출 · `useV2List('rental-billing-schedules')` (`src/components/rental/RentalBillingTab.tsx:27`), `useV2Realtime` (`:29`), `useV2Mutation` (`:28`) | 청구일정: `/api/v2/r/rental-billing-schedules`<br>송장연결: `/api/v2/r/rental-invoice-links` (**readOnly**)<br>전용 청구: `POST /api/v2/groupware/rental-contracts/[id]/bill` | ① 청구 일정 생성: `POST /api/v2/r/rental-billing-schedules` (결정론적 멱등키 `rental-schedule:${contract}:${date}`, `:42`)<br>② 청구 전표 생성: UI 버튼 비활성화 (`:57`) | **부분 (일정 v2 완료, 전표생성 미연결)** |
  | `[lang]/collaboration/rental` | `src/components/rental/RentalAgingTab.tsx` | 순수 로직 호출 · `calculateRentalAging` (`src/components/rental/RentalAgingTab.tsx:14`) | N/A (순수 클라이언트 시뮬레이터) | 쓰기 없음 | 완료(순수로직) |
