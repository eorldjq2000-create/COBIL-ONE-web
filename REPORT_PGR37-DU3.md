# REPORT: PGR37-DU3 이행 보고서

## 1. 개요 및 계획 요약
- **계약 번들**: D-U3 — BI 다차원 분석 & AI MRP 발주 알림 화면 연결 계약
- **Intent**: BI 대시보드를 `GET /api/v2/analytics/products` 및 `GET /api/v2/analytics/abc`로 전환하고 발주 추천 푸시 연동
- **위험도**: Medium
- **작업 원칙**: /1 ponytail, Only owns, 포그라운드 실행, BOM 없음, 커밋/push 없음, 200줄 래칫 준수

---

## 2. 실패하는 시험 후보 및 최초 실패 증거

### 신규 작성된 UI 시험
- 파일: `src/app/[lang]/analytics/bi/__tests__/bi.ui.test.tsx`
- 시험명: `should fetch products from /api/v2/analytics/products and trigger purchase recommendation with idempotency key`
- 요구 단언:
  - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/analytics/products', expect.anything())`
  - `expect(recommendRes.status).toBe(200)`
  - `expect(recommendHeaders['Idempotency-Key']).toBeDefined()`

### 최초 실행 실패 로그 (원문)
```text
 FAIL  src/app/[lang]/analytics/bi/__tests__/bi.ui.test.tsx > BI Dashboard & AI MRP UI Tests (v2) > should fetch products from /api/v2/analytics/products and trigger purchase recommendation with idempotency key
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/analytics/products', …(1) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/analytics/products",
-   Anything,
+   "/api/analytics/bi",
  ]


Number of calls: 1

Test Files  1 failed (1)
     Tests  1 failed (1)
```

---

## 3. 수정 및 신규 생성 파일 목록 (`owns` 범위 대조)

| 파일 경로 | 작업 내용 | 줄 수 (기준: 199줄 이하) | owns 포함 여부 |
|---|---|---|---|
| `src/app/[lang]/analytics/bi/components/BiContent.tsx` | v2 엔드포인트 연동, 데모 모드 제거, 멱등키 주입, i18n 적용 | 170줄 | 예 (`owns`) |
| `src/app/[lang]/analytics/bi/__tests__/bi.ui.test.tsx` | 신규 UI 컴포넌트 단위/연동 테스트 | 112줄 | 예 (`owns`) |
| `tests/pg/w4_d_u3_bi.test.ts` | 신규 PG DB 엔드포인트 및 엔진 통합 테스트 | 119줄 | 예 (`owns`) |
| `REPORT_PGR37-DU3.md` | 작업 완료 및 검증 이행 보고서 | - | 예 (`owns`) |

*(미수정 대상 확인: `src/app/[lang]/analytics/bi/page.tsx`, `src/lib/analytics/aiMrpEngine.ts`, `tests/pg/w4_d_bi.test.ts`, `tests/pg/w4_d_http.test.ts`는 기존 상태 정상 호환 확인)*

---

## 4. 구현 세부 내역

1. **`BiContent.tsx` v2 API 전환**:
   - 기존 레거시 `GET /api/analytics/bi` 및 `FeatureFlagContext` 데모 모드 의존 제거.
   - `GET /api/v2/analytics/products` (품목별 매출·수량) 및 `GET /api/v2/analytics/abc` 호출로 전환.
   - `topProduct` 기반 실데이터 소요량 산출(`calculateAiMrpDemand`) 및 파레토 분석(`calculateAbcClassification`) 수행.

2. **발주 추천 푸시 발송 멱등키(Idempotency-Key) 주입**:
   - `AI 권장 발주 푸시 발송` 버튼 클릭 시 `POST /api/v2/r/purchase-recommendation-queues` 호출.
   - `crypto.randomUUID()`를 통해 고유 `Idempotency-Key` 헤더를 필수 주입하여 중복 발송 방어.
   - 요청 재시도 시 동일 멱등키를 유지하고, 성공 시 새로운 멱등키로 갱신.

3. **품질 및 아키텍처 규칙 준수**:
   - 신규 파일 및 수정 파일 모두 200줄 래칫 준수 (`BiContent.tsx`: 170줄, `bi.ui.test.tsx`: 112줄, `w4_d_u3_bi.test.ts`: 119줄).
   - 다국어 i18n (`t(...)`) 적용 및 `useEffect` 의존성 누수 차단.

---

## 5. 최종 검증 결과 (포그라운드 실행)

### 1) TypeScript 컴파일 검사 (`npx tsc --noEmit`)
- **Exit Code**: 0
- **결과**: No errors.

### 2) 신규 UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/analytics/bi/__tests__/bi.ui.test.tsx`)
- **Exit Code**: 0
```text
 RUN  v4.1.12 A:/lanes/pgr37-du3

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  20:53:30
   Duration  1.36s (transform 54ms, setup 0ms, import 322ms, tests 107ms, environment 758ms)
```

### 3) PG 통합 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_d_bi.test.ts tests/pg/w4_d_http.test.ts tests/pg/w4_d_u3_bi.test.ts`)
- **Exit Code**: 0
```text
 RUN  v4.1.12 A:/lanes/pgr37-du3

 Test Files  3 passed (3)
      Tests  13 passed (13)
   Start at  20:54:21
   Duration  9.56s (transform 960ms, setup 0ms, import 2.49s, tests 6.38s, environment 0ms)
```

### 4) 하네스 가드 스크립트 실행
- **`node scripts/harness/line-guard.mjs`**: Exit Code 0
  - `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  - `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- **`node scripts/harness/view-inline-guard.mjs`**: Exit Code 0
  - `PASS view-inline guard: 0 violations found`
- **`node scripts/harness/modal-portal-guard.mjs`**: Exit Code 0
  - `[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)`

---

## 6. 남은 항목 및 블로커
- **open**: none
- **owns 밖 수정 파일**: 없음
- **남은 막음**: 없음
