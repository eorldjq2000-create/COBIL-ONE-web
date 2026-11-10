# REPORT_PGR37-DU1: D-U1 경영 분석 & BEP 예측 화면 v2 전환 이행 보고서

## 1. 개요
- **목적**: PGR37-DU1 / W4 묶음 1 (D-U1) 계약 이행 — AI 경영 예측 대시보드 화면을 레거시 `/api/analytics/overview`에서 `GET /api/v2/analytics/overview`로 완전히 전환하고 실패하는 시험부터 작성하여 검증.
- **파일 편집 + CLI 만으로 가능한가**: **yes**

---

## 2. 실패하는 시험 선행 확인 (TDD 검증 증적)
새로 작성된 `src/app/[lang]/(dashboard)/analytics/__tests__/analytics.ui.test.tsx`에서 v2 호출 단언을 실행하여, `useAnalyticsData.ts` 수정 전 레거시 `/api/analytics/overview` 호출로 인해 실패함을 사전에 확인했습니다.

### 실패 실행 로그 원문
```
 RUN  v4.1.12 A:/lanes/pgr37-du1

 ❯ src/app/[lang]/(dashboard)/analytics/__tests__/analytics.ui.test.tsx (1 test | 1 failed) 1061ms
     × should fetch analytics overview from /api/v2/analytics/overview and render BEP cards 1060ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/(dashboard)/analytics/__tests__/analytics.ui.test.tsx > D-U1: Analytics Dashboard UI (v2) > should fetch analytics overview from /api/v2/analytics/overview and render BEP cards
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Received:

  1st vi.fn() call:

  [
-   StringContaining "/api/v2/analytics/overview",
-   Anything,
+   "/api/analytics/overview",
+   {
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer mock-token",
+       "Content-Type": "application/json",
+     },
+   },
  ]

Number of calls: 1
```

---

## 3. 수정 및 신규 생성 파일 목록 (owns 대조)

모든 작업은 PLAN.md의 `owns` 목록 내에서만 수술적으로 진행되었습니다.

| 파일 경로 | 작업 내용 | owns 포함 여부 |
|---|---|---|
| `src/app/[lang]/(dashboard)/analytics/useAnalyticsData.ts` | `/api/analytics/overview` 호출을 `GET /api/v2/analytics/overview`로 전환, `x-company-id` 헤더 바인딩, v2 스키마 필드(`expenses_hidden`, `days_in_month`, `current_day`, 문자열 금액 처리) 매핑 개선 | ✅ owns 포함 |
| `src/app/[lang]/(dashboard)/analytics/AnalyticsAreaChart.tsx` | UI 표준에 맞추어 `₩` 통화 기호를 다국어 통화 표기 `${t('원')}`으로 교체 | ✅ owns 포함 |
| `src/app/[lang]/(dashboard)/analytics/useAnalyticsData.test.ts` | `/api/v2/analytics/overview` 정적 단언 갱신 및 v2 문자열 금액 입력 처리 단위 테스트 추가 | ✅ owns 포함 |
| `src/app/[lang]/(dashboard)/analytics/__tests__/analytics.ui.test.tsx` | (신규) D-U1 v2 엔드포인트 연동 및 BEP 카드 렌더링 검증 UI 테스트 | ✅ owns 포함 |
| `tests/pg/w4_d_u1_analytics.test.ts` | (신규) 실제 Postgres 환경에서 `GET /api/v2/analytics/overview` 계약(필드 일치, x-company-id 검증, 권한별 expenses_hidden) 검증 | ✅ owns 포함 |
| `REPORT_PGR37-DU1.md` | (신규) 이행 및 검증 보고서 작성 | ✅ owns 포함 |

---

## 4. 세부 구현 사항
1. **v2 엔드포인트 전환**:
   - `useAnalyticsData.ts`에서 `apiFetch('/api/v2/analytics/overview', { headers: { 'x-company-id': company_code } })`를 호출하도록 변경.
   - `data.expenses_hidden`, `data.days_in_month`, `data.current_day` 필드 안전 파싱(`??` 널 병합).
   - 문자열 형태의 금액(`data.sales.total`, `data.expenses.total`)을 `Number()`로 파싱하여 BEP 계산 엔진(`calculateFinancialPrediction`)에 안전하게 전달.
2. **목(Mock) 검증 규칙 준수**:
   - UI 테스트 `analytics.ui.test.tsx`의 fetch 목은 요청의 경로(`/api/v2/analytics/overview`), HTTP 메소드(`GET`), 그리고 `x-company-id` 헤더가 유효할 때만 200 성공 응답을 반환하도록 구현.
3. **코드 품질 및 거버넌스 준수**:
   - 모든 신규/수정 파일 line-guard (200줄 미만) 준수.
   - i18n 규격 준수: `AnalyticsAreaChart.tsx` 내 하드코딩된 `₩` 기호를 `${t('원')}`으로 정리.
   - 쓰기 버튼 없음 (N/A).

---

## 5. 최종 검증 결과 (Exit 0 확인)

### (1) 관련 테스트 실행 결과
- **UI 테스트 (`analytics.ui.test.tsx`)**:
  ```
  npx vitest run 'src/app/[lang]/(dashboard)/analytics/__tests__/analytics.ui.test.tsx' -c vitest.ui.config.mts
  Test Files  1 passed (1)
  Tests       1 passed (1)
  Exit code:  0
  ```
- **데이터 훅 테스트 (`useAnalyticsData.test.ts`)**:
  ```
  npx vitest run 'src/app/[lang]/(dashboard)/analytics/useAnalyticsData.test.ts'
  Test Files  1 passed (1)
  Tests       5 passed (5)
  Exit code:  0
  ```
- **PG D-U1 신규 테스트 (`tests/pg/w4_d_u1_analytics.test.ts`)**:
  ```
  npx vitest run tests/pg/w4_d_u1_analytics.test.ts -c vitest.pg.config.mts
  Test Files  1 passed (1)
  Tests       4 passed (4)
  Exit code:  0
  ```
- **기존 PG 분석 테스트 (`tests/pg/w4_d_analytics.test.ts`)**:
  ```
  npx vitest run tests/pg/w4_d_analytics.test.ts -c vitest.pg.config.mts
  Test Files  1 passed (1)
  Tests       6 passed (6)
  Exit code:  0
  ```
- **기존 PG KPI Overview 테스트 (`tests/pg/pgr7_kpi_overview.test.ts`)**:
  ```
  npx vitest run tests/pg/pgr7_kpi_overview.test.ts -c vitest.pg.config.mts
  Test Files  1 passed (1)
  Tests       6 passed (6)
  Exit code:  0
  ```
- **재무 예측 계산기 테스트 (`src/lib/ai/financialPredictor.test.ts`)**:
  ```
  npx vitest run src/lib/ai/financialPredictor.test.ts
  Test Files  1 passed (1)
  Tests       5 passed (5)
  Exit code:  0
  ```

### (2) TypeScript 타입체크 (`npx tsc --noEmit`)
- 실행 결과: 에러 0건, **Exit code 0**

### (3) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  ```
  [Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  Exit code: 0
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```
  PASS view-inline guard: 0 violations found
  Exit code: 0
  ```
- `node scripts/harness/line-guard.mjs`:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  Exit code: 0
  ```

---

## 6. 미처리 및 범위 밖 항목
- 처리하지 못한 항목: 없음 (계약된 모든 작업 완료).
- 작업 중 발견했으나 고치지 않은 것: 없음 (`owns` 밖 파일 미수정).
- 커밋 및 push: PLAN.md 지침("커밋하지 마라")에 따라 수행하지 않음.
