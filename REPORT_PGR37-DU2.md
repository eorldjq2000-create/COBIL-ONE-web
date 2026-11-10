# REPORT: PGR37-DU2 이행 보고서

## 1. 개요
- **계약 ID**: PGR37-DU2 (묶음 2: D-U2 — AI 거버넌스 관제소 화면 연결 계약)
- **목적**: AI 거버넌스 화면의 사용량 조회를 레거시 `/api/ai/usage`에서 v2 엔드포인트 `GET /api/v2/ai/usage`로 전환하고 잔여 토큰/기능별 사용량 정상 시각화 및 검증
- **수행 방식**: 포그라운드 실행, 하위 에이전트 미사용, `owns` 한정 수술적 변경, BOM 없음

---

## 2. 실패하는 시험 후보 및 최초 실패 기록 (Red Phase)

### 2.1 작성한 실패 시험 후보
- 파일: `src/app/[lang]/ai-governance/__tests__/aiGovernance.ui.test.tsx`
- 시험명: `should load AI usage from /api/v2/ai/usage and display token balance`
- 단언:
  - `expect(mockFetch).toHaveBeenCalledWith('/api/v2/ai/usage', expect.anything())`
  - `expect(screen.getByText('AI 잔여 토큰')).toBeDefined()`
  - `expect(screen.getByText('이번 달 기능별 사용량')).toBeDefined()`

### 2.2 최초 실행 실패 원문
```text
 RUN  v4.1.12 A:/lanes/pgr37-du2

 ❯ src/app/[lang]/ai-governance/__tests__/aiGovernance.ui.test.tsx (1 test | 1 failed) 1043ms
     × should load AI usage from /api/v2/ai/usage and display token balance 1042ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/ai-governance/__tests__/aiGovernance.ui.test.tsx > AI Governance UI Tests (v2 Compliance) > should load AI usage from /api/v2/ai/usage and display token balance
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/ai/usage', Anything ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/ai/usage",
-   Anything,
+   "/api/ai/usage",
  ]


Number of calls: 1

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  20:50:18
   Duration  2.24s
```

---

## 3. 이행 내역 (Green Phase)

1. **`src/app/[lang]/ai-governance/components/AiGovernanceContent.tsx` v2 전환**
   - 레거시 `fetch('/api/ai/usage')` 호출을 `v2Fetch<AiUsageData>('/api/v2/ai/usage', { companyId: companyCode || undefined })`로 전면 교체
   - `useAuth()`에서 테넌트 격리를 위한 `company_code`를 추출하여 전달 (원시값 바인딩으로 `useEffect` 의존성 오염 차단)
   - 현재 v2 백엔드 기본 반환 DTO(`total_requests`, `total_input_tokens`, `total_output_tokens`, `by_model`)와 D-S 보강 예정 DTO(`balance`, `monthlyUsageByFeature`, `recentLogs`)를 모두 안전하게 수용하는 정규화 폴백 파서 구현
   - 200줄 래칫 가드 준수를 위해 코드를 165줄로 컴팩트하게 정리 (기준선 0 초과 0건 유지)

2. **신규 UI 테스트 슈트 구축**
   - `src/app/[lang]/ai-governance/__tests__/aiGovernance.ui.test.tsx`:
     - v2 호출 경로 및 `x-company-id` 헤더 엄격 검증 목 기반 테스트
     - 토큰 잔액 및 기능별 사용량, 최근 로그 렌더링 검증
     - 서버 DTO 미보강 시에도 크래시 없이 기본 집계 표시 검증

3. **신규 PG 백엔드 연동 테스트 구축**
   - `tests/pg/w4_d_u2_ai_governance.test.ts`:
     - 실제 PostgreSQL 인스턴스(127.0.0.1:5432) 환경에서 `GET /api/v2/ai/usage` 호출 및 사용량 요약 DTO 검증
     - 테넌트 격리(BOLA) 방어 검증: 타사 토큰으로 접근 시 403 거부 검증

---

## 4. 수정한 파일 목록 (`owns` 대조)

| 파일 경로 | owns 여부 | 상태 |
|---|---|---|
| `src/app/[lang]/ai-governance/components/AiGovernanceContent.tsx` | YES | 수정 완료 (`v2Fetch` 전환 및 라인 수 165줄) |
| `src/app/[lang]/ai-governance/__tests__/aiGovernance.ui.test.tsx` | YES | 신규 생성 (UI 테스트 3건) |
| `tests/pg/w4_d_u2_ai_governance.test.ts` | YES | 신규 생성 (PG 통합 테스트 2건) |
| `REPORT_PGR37-DU2.md` | YES | 신규 생성 (본 보고서) |

*`owns` 외 파일은 전혀 수정하지 않았습니다.*

---

## 5. 최종 검증 결과 (Exit 0 확인)

### 5.1 TypeScript 컴파일 검증 (`npx tsc --noEmit`)
```text
Command: npx tsc --noEmit
Exit code: 0
Output: No type errors.
```

### 5.2 UI 테스트 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/ai-governance/__tests__/aiGovernance.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-du2

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  20:53:36
   Duration  1.41s
Exit code: 0
```

### 5.3 PG 테스트 (`tests/pg/w4_d_u2_ai_governance.test.ts tests/pg/w4_d_ai_usage.test.ts tests/pg/w4_d_ai_boundary.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-du2

 Test Files  3 passed (3)
      Tests  11 passed (11)
   Start at  20:53:48
   Duration  7.72s
Exit code: 0
```

### 5.4 하네스 가드 검증
```text
[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit code: 0
```

---

## 6. 서버 및 의존성 비고
- **서버가 "없음"이라 막히는 항목**:
  - D-S 번들에서 `/api/v2/ai/usage` 엔드포인트에 `balance`, `monthlyUsageByFeature`, `recentLogs` 필드가 보강되어야 합니다.
  - 현재 화면단(`AiGovernanceContent.tsx`)에서는 백엔드가 `by_model`만 반환하더라도 토큰 합산 및 안전한 폴백을 통해 정상 작동하도록 양방향 호환 처리가 적용되어 있어 배포 순서와 무관하게 시스템 무결성이 보장됩니다.
- **쓰기 버튼 및 멱등키 처리**:
  - 본 화면은 AI 거버넌스 및 사용량 관제 조회 전용 화면으로 쓰기 버튼 없음 (N/A).
- **미처리 항목**: 없음 (PLAN.md 요구사항 100% 완수).
- **범위 밖이라 고치지 않은 항목**: 없음.
