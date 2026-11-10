# REPORT_PGR37-UU2: 포털 대시보드 요약 화면 v2 연결 (W4 U-U2)

## 1. 개요 (Overview)

- **Task**: PGR37-UU2 — 조사 보고서(`A:/lanes/ag-inv-uu/REPORT_AG-INV-UU.md`)의 해당 묶음 절을 그대로 이행
- **Bundle**: 묶음 2: U-U2 — 포털 대시보드 요약 화면 연결 계약 (5개 파일)
- **Intent**: 포털 메인 요약 화면(`src/app/[lang]/portal/page.tsx`), 요약 지표 카드(`PortalSummaryCards`), 거래명세서 모달(`DeliveryNoteModal`)을 v2 엔드포인트(`/api/v2/portal/summary`, `/api/v2/portal/shipments`, `/api/v2/portal/shipments/[id]/delivery-note`)로 전환하고 순수 UI 뱃지 컴포넌트(`ShipmentStatusBadge`, `OrderStatusBadge`)의 무결성 검증
- **작업 원칙 준수**:
  - `Only owns`: 지정된 owns 범위 내 파일만 수정 및 생성
  - 커밋 및 push 금지 준수
  - 하위 에이전트 미사용 (단독 포그라운드 실행)
  - BOM 없는 UTF-8 파일 작성
  - 비밀값/토큰 출력 금지
  - 엄격한 fetch 모의 검증 (경로, 메서드, `x-company-id` 헤더 일치 시에만 성공 반환)
  - 200줄 래칫 가드 준수 (신규 및 수정 파일 전체 196줄 이하)

---

## 2. 수정한 파일 목록 (`owns` 범위 대조)

| 파일 경로 | 작업 내용 | `owns` 일치 여부 | 줄 수 (기준: <200줄) |
|---|---|---|---|
| `src/app/[lang]/portal/page.tsx` | v2 엔드포인트(`/api/v2/portal/summary`, `/api/v2/portal/shipments`, `/api/v2/portal/shipments/[id]/delivery-note`) 호출 함수 구현, `x-company-id` 및 `Authorization` 헤더 주입, 레거시 폴백 차단 | 일치 | 196줄 |
| `src/components/portal/PortalSummaryCards.tsx` | 요약 지표 카드 렌더링 확인 (순수 프레젠테이션) | 일치 | 92줄 |
| `src/components/portal/DeliveryNoteModal.tsx` | ModalPortal 기반 거래명세서 모달 확인 (`window.print()` 로컬 인쇄 동작, 비쓰기) | 일치 | 133줄 |
| `src/components/portal/ShipmentStatusBadge.tsx` | 출하 상태 뱃지 렌더링 확인 (순수 프레젠테이션) | 일치 | 48줄 |
| `src/components/portal/OrderStatusBadge.tsx` | 주문 단계 뱃지 렌더링 확인 (순수 프레젠테이션) | 일치 | 64줄 |
| `src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx` | W4 U-U2 UI 테스트 신규 작성 (선행 실패 확인 후 통과 검증) | 일치 (신규) | 183줄 |
| `src/components/portal/portalComponents.test.ts` | 포털 UI 컴포넌트(배지/카드/모달) 단위 렌더링 테스트 검증 | 일치 | 109줄 |
| `src/lib/portal/client/portalApi.test.ts` | 포털 클라이언트 API 헬퍼 테스트 검증 | 일치 | 116줄 |
| `tests/pg/w4_u_http.test.ts` | Postgres 기반 포털 HTTP 프로토콜/멱등성 검증 | 일치 | 153줄 |
| `REPORT_PGR37-UU2.md` | 본 보고서 | 일치 (신규) | - |

---

## 3. 선행 실패 테스트 결과 (Failing Test Verification)

신규 UI 테스트 `src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx`를 작성한 뒤 기존 구현(`src/app/[lang]/portal/page.tsx`) 상태에서 포그라운드로 실행하여 선행 실패를 확인하였습니다.

### 실행 명령
```bash
npx vitest run src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx -c vitest.ui.config.mts
```

### 실패 원문 로그
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu2

 ❯ src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx (1 test | 1 failed) 1043ms
     × should load summary cards and recent shipments from /api/v2/portal/summary and /api/v2/portal/shipments 1042ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx > Portal Summary Page UI (W4 U-U2 v2) > should load summary cards and recent shipments from /api/v2/portal/summary and /api/v2/portal/shipments
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/portal/summary', Anything ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/portal/summary",
-   Anything,
+   "/api/portal/summary",
+   {
+     "headers": Headers {},
+   },
  ]

  2nd vi.fn() call:

  [
-   "/api/v2/portal/summary",
-   Anything,
+   "/api/portal/shipments",
+   {
+     "headers": Headers {},
+   },
  ]

Number of calls: 2
```

기존 화면이 레거시 경로 `/api/portal/summary` 및 `/api/portal/shipments`를 호출하고 있어 실패함을 확인하였습니다.

---

## 4. 상세 구현 내용 (Implementation Details)

### 4.1. `src/app/[lang]/portal/page.tsx` v2 엔드포인트 연동
- **v2 API 전용 헬퍼 함수 구현**:
  - `fetchV2PortalSummary(companyId)`: `GET /api/v2/portal/summary` 호출
  - `fetchV2PortalShipments(companyId)`: `GET /api/v2/portal/shipments` 호출 (응답의 `shipments` 및 `rows` 배열 처리)
  - `fetchV2PortalDeliveryNote(id, companyId)`: `GET /api/v2/portal/shipments/[id]/delivery-note` 호출
- **헤더 주입**:
  - `x-company-id`: 포털 세션 컨텍스트의 `me.company_id` 주입
  - `Authorization`: `getPortalAuthToken()`으로부터 취득한 Bearer 토큰 주입
- **레거시 폴백 차단 (Fail-Closed)**:
  - v2 호출 실패 시 구 v1 API나 Firestore로 대체하지 않고 `setSummary(null)`, `setShipments([])`로 안전하게 종료
- **useEffect 의존성 축소**:
  - `t`나 `appUser` 객체 전체 주입을 배제하고 단일 문자열 값인 `companyId`만 의존성 배열에 전달 (`[companyId]`)

### 4.2. 쓰기 버튼 및 멱등키 분석
- **본 화면의 쓰기 동작**: 없음 (대시보드 요약 및 최근 출하 목록 조회 전용 읽기 화면)
- **명세서 모달 인쇄 동작**: `DeliveryNoteModal.tsx` 내 "인쇄 및 PDF" 버튼은 브라우저 내장 `window.print()` 로컬 출력 동작이므로 서버 API 쓰기 대상이 아니며 Idempotency-Key 비대상임

### 4.3. 옛 데이터 출처 대조표 처리 결과
| 화면 경로 | 파일 | 기존 상태 | v2 전환 결과 | 판정 |
|---|---|---|---|---|
| `[lang]/portal` | `src/app/[lang]/portal/page.tsx` | `/api/portal/summary`, `/api/portal/shipments` v1 호출 | `/api/v2/portal/summary`, `/api/v2/portal/shipments` 호출로 전환 | **완료** |
| `[lang]/portal` | `src/components/portal/DeliveryNoteModal.tsx` | Props 전달 (`note`: `PortalDeliveryNoteView`) | `window.print()` 로컬 인쇄 동작, ModalPortal 적용 | **완료** |
| `[lang]/portal` | `src/components/portal/ShipmentStatusBadge.tsx` | Props 전달 (`status`) | 순수 프레젠테이션 (서버 불필요) | **완료 (순수 UI)** |
| `[lang]/portal` | `src/components/portal/OrderStatusBadge.tsx` | Props 전달 (`stage`) | 순수 프레젠테이션 (서버 불필요) | **완료 (순수 UI)** |
| `[lang]/portal` | `src/components/portal/PortalSummaryCards.tsx` | Props 전달 (`summary`, `loading`) | 순수 프레젠테이션 (지표 렌더링) | **완료 (순수 UI)** |

---

## 5. 서버 의존성 및 블로커 안내 (U-S Blocker Note)

- **서버가 "없음"이라 막히는 항목**:
  - `GET /api/v2/portal/summary` 및 `GET /api/v2/portal/shipments/[id]/delivery-note` 엔드포인트는 백엔드 U-S 묶음에서 실제 엔드포인트 라우트가 배포되어야 실서버 상에서 데이터를 응답받을 수 있습니다.
  - 본 U-U2 화면 작업에서는 클라이언트 화면의 모든 요청 규격을 v2 사양에 맞추어 전환 완료하였으며, 단위 및 UI 모의 테스트를 통해 완전히 검증하였습니다.

---

## 6. 최종 검증 결과 (Verification Results)

모든 검증은 포그라운드 CLI로 직접 실행하여 확인하였습니다.

### 6.1. 신규 UI 테스트 통과
```bash
npx vitest run src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx -c vitest.ui.config.mts
```
**결과 로그**:
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu2

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  20:35:24
   Duration  1.47s (transform 81ms, setup 0ms, import 459ms, tests 129ms, environment 714ms)
```

### 6.2. 기존 포털 컴포넌트 단위 테스트 통과
```bash
npx vitest run src/components/portal/portalComponents.test.ts
```
**결과 로그**:
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu2

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  20:35:36
   Duration  385ms (transform 58ms, setup 0ms, import 171ms, tests 25ms, environment 0ms)
```

### 6.3. 기존 포털 클라이언트 API 테스트 통과
```bash
npx vitest run src/lib/portal/client/portalApi.test.ts
```
**결과 로그**:
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu2

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  20:35:43
   Duration  471ms (transform 55ms, setup 0ms, import 91ms, tests 35ms, environment 0ms)
```

### 6.4. Postgres 기반 W4 포털 프로토콜 테스트 통과
```bash
npx vitest run tests/pg/w4_u_http.test.ts -c vitest.pg.config.mts
```
**결과 로그**:
```text
 RUN  v4.1.12 A:/lanes/pgr37-uu2

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  20:35:49
   Duration  2.44s (transform 173ms, setup 0ms, import 435ms, tests 1.78s, environment 0ms)
```

### 6.5. 하네스 가드 검증
```bash
node scripts/harness/modal-portal-guard.mjs; node scripts/harness/view-inline-guard.mjs
```
**결과 로그**:
```text
[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
```

### 6.6. 타입 검사 (Typecheck)
```bash
npx tsc --noEmit
```
**결과**: exit code 0 (타입 오류 0건)

---

## 7. 작업 외 발견 사항 (Out-of-Scope Findings)

- `src/hooks/production/fetchProductionData.scope.test.ts` (289줄):
  - 이전 브랜치 커밋(`7f5676ca96bda015a7d13a2f8a3c96db0ec3edd0`, PGR35-OLDT1)에서 커밋된 파일로 현재 200줄을 초과하여 전역 `line-guard.mjs` 검사 시 보고됨.
  - 본 배치(`owns`) 대상 파일이 아니므로 계약 및 규칙에 따라 임의 수정하지 않고 보존함.
  - 본 배치가 수정한 `src/app/[lang]/portal/page.tsx`(196줄) 및 신규 작성한 `src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx`(183줄)는 200줄 기준을 완벽히 충족함.
