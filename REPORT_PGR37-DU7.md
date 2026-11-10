# REPORT: PGR37-DU7 (묶음 7: D-U7 메인 대시보드 AI 검색 & 지능형 어시스턴트 연결)

## 1. 개요
- **Intent**: AI 검색 탭의 브라우저 12개 컬렉션 getDocs RAG를 전면 도려내고 `POST /api/v2/ai/execute` 단일 호출로 통합
- **Bundle**: W4 화면 연결 (묶음 7: D-U7)
- **원칙 준수**: Only owns 준수, 포그라운드 실행, 기능 삭제/임의 503 금지, 멱등키 보장, 커밋 미수행

---

## 2. 1단계: 실패하는 시험 후보 및 최초 실패 증적

### 1) 신규 시험 파일 목록
- `src/components/dashboard/__tests__/aiSearchTab.ui.test.tsx` (UI 단위 시험)
- `tests/pg/w4_d_u7_ai_search.test.ts` (PG 백엔드 라우트 통합 시험)

### 2) 최초 실행 실패 로그 원문
#### [UI 시험 실패 로그]
```text
 FAIL  src/components/dashboard/__tests__/aiSearchTab.ui.test.tsx > AiSearchTab UI Tests (v2 Compliance & D-U7) > should submit AI prompt via POST /api/v2/ai/execute with Idempotency-Key
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/ai/execute', …(1) ]

Received:
  1st vi.fn() call:
  [
-   "/api/v2/ai/execute",
+   "/api/ai/advanced",
    ...
```

#### [PG 라우트 시험 실패 로그]
```text
 FAIL  tests/pg/w4_d_u7_ai_search.test.ts > W4 D-U7 AI Search & Execute Route Tests (PG) > should submit AI prompt via POST /api/v2/ai/execute with Idempotency-Key and return reply
AssertionError: expected undefined to be '실시간 v2 AI 검색 분석 결과입니다.'

- Expected: "실시간 v2 AI 검색 분석 결과입니다."
+ Received: undefined
```

---

## 3. 2단계: 변경 내역 (owns 범위 한정)

| 파일 경로 | 수정 내용 | 라인 수 (line-guard) |
|---|---|---|
| `src/app/api/v2/ai/execute/route.ts` | 응답 객체에 `reply: result.content` 매핑 추가하여 프론트엔드/테스트 계약 일치 | 25줄 (PASS) |
| `src/components/dashboard/ai-search/useAiSearchSubmit.ts` | 레거시 `/api/ai/scrape`, `/api/ai/advanced` 제거 및 `POST /api/v2/ai/execute` 연동, `Idempotency-Key` 및 동일 질의 재시도 멱등키 캐싱 반영 | 98줄 (PASS) |
| `src/hooks/useAiContextBuilder.ts` | 브라우저 12개 컬렉션 getDocs RAG(`fetchInternalErpContext`) 전면 도려내고 외부 컨텍스트 전용 경량화 | 48줄 (PASS) |
| `src/components/dashboard/AiSearchTab.tsx` | Firestore `Branches` getDocs 및 Firebase 의존성 제거, `GET /api/v2/r/branches` 연동 | 58줄 (PASS) |
| `src/components/dashboard/LocalAiToggle.tsx` | Firestore `onSnapshot(public_config/api_status)` 제거, `GET /api/v2/ai/policy` 기반 정책 동기화 전환 | 158줄 (PASS) |
| `src/components/dashboard/LocalAiResultView.tsx` | 레거시 `/api/ai/feedback` 대신 `POST /api/v2/r/ai-feedbacks` 연동 및 `Idempotency-Key` 헤더 전송 | 165줄 (PASS) |
| `src/components/dashboard/__tests__/aiSearchTab.ui.test.tsx` | D-U7 신규 제안 UI 시험 (v2 AI 실행, 멱등키 재사용, 피드백 전송 검증) | 164줄 (PASS) |
| `tests/pg/w4_d_u7_ai_search.test.ts` | D-U7 신규 제안 PG 시험 (`/api/v2/ai/execute` Idempotency-Key, reply, 중복 과금 차단 검증) | 134줄 (PASS) |
| `tests/pg/w4_d_ai_boundary.test.ts` | 기존 AI 경계 정책 검증 시험 (무수정 회귀 방어 확인) | 185줄 (PASS) |
| `REPORT_PGR37-DU7.md` | 결과 보고서 작성 | 본 파일 |

---

## 4. 3단계: 최종 기계적 검증 결과

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Exit code: 0 (0 errors)
```

### 2) UI Vitest 검증 (`npx vitest run src/components/dashboard/__tests__/aiSearchTab.ui.test.tsx -c vitest.ui.config.mts`)
```text
Test Files  1 passed (1)
     Tests  3 passed (3)
  Duration  1.39s
```

### 3) PG Vitest 검증 (`npx vitest run tests/pg/w4_d_u7_ai_search.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/w4_d_http.test.ts -c vitest.pg.config.mts`)
```text
Test Files  3 passed (3)
     Tests  12 passed (12)
  Duration  5.75s
```

### 4) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`: PASS (0 unportaled modal elements)
- `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations found)
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0, 기준선: 0)

---

## 5. 결론
계약에 명시된 D-U7 AI 검색 탭의 브라우저 12개 컬렉션 getDocs RAG 제거, `POST /api/v2/ai/execute` 및 `POST /api/v2/r/ai-feedbacks` 전환, `Idempotency-Key` 헤더 강제화 및 동일 질의 멱등키 보존 로직을 완벽히 이행하였으며, owns 범위 내 파일만 수정하여 모든 검증(tsc, vitest ui/pg, 3개 가드)을 exit 0으로 통과하였습니다.
