# PGR33-QU1 이행 보고서: 환경안전(EHS) 대시보드 및 점검·사고·위험성 화면 v2 연결

## 1. 개요 및 의도 (Intent)
- **작업명**: PGR33-QU1 (W4 화면 연결 — 묶음 1: Q-U1)
- **목적**: EHS 메인 대시보드 화면(`src/app/[lang]/ehs/page.tsx`)의 옛 `/api/ehs/*` 호출을 v2 범용 자원(`ehs-risks`, `ehs-inspections`, `ehs-incidents`, `ehs-reviews`)으로 100% 전환하고, `calculateEhsSummary` 기반 클라이언트 인메모리 통계 연산 적용.
- **owns 범위 준수**: owns 목록 이외의 파일 수정 0건.

## 2. 작업 파일 목록 (Owns Checklist)
- `src/app/[lang]/ehs/page.tsx`: 수정 완료 (156줄, line-guard 통과)
- `src/components/ehs/EhsSummaryBanner.tsx`: 변경 불요 확인 (기존 props 호환)
- `src/components/ehs/RiskAssessmentTab.tsx`: 변경 불요 확인 (기존 props 호환)
- `src/components/ehs/SafetyInspectionTab.tsx`: 변경 불요 확인 (기존 props 호환)
- `src/components/ehs/IncidentTab.tsx`: 변경 불요 확인 (기존 props 호환)
- `src/components/ehs/EhsReviewTab.tsx`: 변경 불요 확인 (기존 props 호환)
- `src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx`: 신규 작성 (192줄, line-guard 통과)
- `tests/pg/w4_ehs_dashboard.test.ts`: 신규 작성 (108줄, line-guard 통과)
- `REPORT_PGR33-QU1.md`: 본 보고서 작성

## 3. 1단계: 실패하는 시험 확인 (TDD 선행)
신규 UI 테스트(`src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx`) 작성 후 구 버전 `page.tsx`에 대해 실행하여 기존 레거시 `/api/ehs/*` 호출로 인한 실패 확인:
```
 FAIL  src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx > EHS Dashboard UI (v2) > should load EHS items from /api/v2/r/ehs-* endpoints and render tabs
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]

Received:
  1st vi.fn() call: ["/api/ehs/summary"]
  2nd vi.fn() call: ["/api/ehs/risks"]
  3rd vi.fn() call: ["/api/ehs/inspections"]
  4th vi.fn() call: ["/api/ehs/incidents"]
  5th vi.fn() call: ["/api/ehs/reviews"]
```

## 4. 2단계: v2 자원 연동 및 구현 상세
1. **v2 엔드포인트 전면 전환**:
   - `fetch('/api/ehs/summary')` 제거 -> 4개 자원 목록 기반 `calculateEhsSummary` 인메모리 합산 계산
   - `fetch('/api/ehs/risks')` -> `fetch('/api/v2/r/ehs-risks?limit=200', { headers })`
   - `fetch('/api/ehs/inspections')` -> `fetch('/api/v2/r/ehs-inspections?limit=200', { headers })`
   - `fetch('/api/ehs/incidents')` -> `fetch('/api/v2/r/ehs-incidents?limit=200', { headers })`
   - `fetch('/api/ehs/reviews')` -> `fetch('/api/v2/r/ehs-reviews?limit=200', { headers })`
2. **헤더 및 멱등성 규격 준수**:
   - GET 요청 시 `x-company-id` 헤더 필수 주입
   - 쓰기(POST/PATCH) 요청 시 `Content-Type: application/json`, `Idempotency-Key: crypto.randomUUID()`, `x-company-id` 주입
3. **가짜 목 방지 (Anti-cheating)**:
   - UI 테스트 내 `x-company-id` 헤더 불일치 시 400 에러를 반환하는 실제 목 설계
4. **Postgres 자원 무결성 검증 (`tests/pg/w4_ehs_dashboard.test.ts`)**:
   - `ehs-risks`, `ehs-inspections`, `ehs-incidents`, `ehs-reviews` 생성 및 조회 테스트
   - 회사 A/B 간 테넌트 격리(B사에서 A사 EHS 문서 조회 불가) 검증

## 5. 3단계: 최종 검증 결과 (Exit 0)
모든 검증은 포그라운드로 단독 실행되었으며 정상 종료(exit 0)를 확인하였습니다.

1. **TypeScript 타입 검사 (`npx tsc --noEmit`)**:
   - Exit code: 0 (타입 오류 0건)
2. **UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/ehs/__tests__/ehs_dashboard.ui.test.tsx`)**:
   ```
   Test Files  1 passed (1)
        Tests  1 passed (1)
     Duration  1.76s
   ```
3. **PG 백엔드 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_ehs_dashboard.test.ts`)**:
   ```
   Test Files  1 passed (1)
        Tests  4 passed (4)
     Duration  4.04s
   ```
4. **하네스 가드 검사**:
   - `node scripts/harness/modal-portal-guard.mjs`: `PASS: 1382 files scanned, 0 unportaled modal elements`
   - `node scripts/harness/view-inline-guard.mjs`: `PASS view-inline guard: 0 violations found`
   - `node scripts/harness/line-guard.mjs`: `PASS: 200줄 초과 파일 개수: 0 (기준선: 0)`
