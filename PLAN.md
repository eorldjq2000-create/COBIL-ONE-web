---
intent: "PGR37-ZU1 — 조사 보고서(ag-inv-zu/REPORT_AG-INV-ZU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/settings/access-logs/page.tsx"
  - "src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx"
  - "src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx"
  - "src/app/[lang]/settings/audit-logs/page.tsx"
  - "src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx"
  - "src/app/[lang]/settings/compliance/worm/page.tsx"
  - "src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx"
  - "src/lib/audit/wormRollbackEngine.ts"
  - "src/app/[lang]/settings/__tests__/audit_access_logs.ui.test.tsx"
  - "tests/pg/audit_redaction.test.ts"
  - "src/app/api/audit/access-logs/route.test.ts"
  - "src/app/api/audit/access-log-reviews/route.test.ts"
  - "src/app/api/audit/access/route.test.ts"
  - "src/lib/audit/accessLog.test.ts"
  - "src/lib/audit/accessLogSeal.test.ts"
  - "src/lib/audit/wormLogger.test.ts"
  - "REPORT_PGR37-ZU1.md"
owns_source: "클로드 확인(11-10) — 위 보고서의 묶음 절 owns 목록을 그대로 옮김(백틱 경로 추출). 통합 브랜치 da9e9ef3 기준."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs"
attempt: 2
prior_failure:
  - "1회차는 화면 시험 파일 하나만 만든 뒤 백그라운드 작업을 기다리며 30분 멈춰 강제 종료됐다 — 시험·tsc 는 모두 포그라운드로 바로 실행하고 결과를 기다려라"
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다. 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.**

## 할 일 — 아래 절이 계약 본문이다(보고서에서 그대로 옮김)
1. 아래 "실패하는 시험 후보"를 먼저 쓰고 실패를 확인(원문을 REPORT 에).
2. 아래 목적대로 owns 안의 화면·훅·서버를 고쳐 시험을 통과시킨다. owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유.
3. 검증(포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, 서버 파일을 바꿨으면 npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

### 묶음 1: Z-U1 — 접속기록·감사로그 점검 및 WORM 대조 연결 계약
- **intent**: 개인정보 접속기록 및 CCTV 감사 로그 조회를 기구현된 `/api/v2/operations/access-logs` 및 `/api/v2/operations/audit`로 전환하고 점검 결과 저장 연결
- **owns**:
  - `src/app/[lang]/settings/access-logs/page.tsx`
  - `src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx`
  - `src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx`
  - `src/app/[lang]/settings/audit-logs/page.tsx`
  - `src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx`
  - `src/app/[lang]/settings/compliance/worm/page.tsx`
  - `src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx`
  - `src/lib/audit/wormRollbackEngine.ts`
  - `src/app/[lang]/settings/__tests__/audit_access_logs.ui.test.tsx` (신규 제안)
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - `src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx:25`: '점검 완료 기록' 버튼 (`POST /api/audit/access-log-reviews`). 현재 `Idempotency-Key` 헤더 미전송(누락). 같은 작업 재시도 시 중복 점검 건으로 쌓임. 전환 시 `crypto.randomUUID()` 기반 멱등키 필수 적용 필요.
  - `AuditLogsContent.tsx`: 읽기 전용 (쓰기 버튼 없음, N/A).
  - `WormComplianceContent.tsx`: 읽기 전용 및 클라이언트 CSV 다운로드 (서버 쓰기 버튼 없음, N/A).
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `tests/pg/audit_redaction.test.ts`
  - `src/app/api/audit/access-logs/route.test.ts`
  - `src/app/api/audit/access-log-reviews/route.test.ts`
  - `src/app/api/audit/access/route.test.ts`
  - `src/lib/audit/accessLog.test.ts`
  - `src/lib/audit/accessLogSeal.test.ts`
  - `src/lib/audit/wormLogger.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should fetch access logs from v2 and submit review with idempotency key`
  - 단언:
    - `expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/api/v2/operations/access-logs'), expect.anything())`
    - `expect(reviewRes.status).toBe(201)` (POST `/api/v2/operations/access-log-reviews`)
    - `expect(reviewHeaders['Idempotency-Key']).toBeDefined()`
- **서버가 "없음"이라 막히는 항목**:
  - Z-S의 `POST /api/v2/operations/access-log-reviews`가 배포되기 전까지는 점검 결과 저장 불가 (단, 로그 조회 자체는 기구현된 `/api/v2/operations/access-logs`로 즉시 전환 가능).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/settings/access-logs` | `src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx` | 옛 API · `GET /api/audit/access-logs?from=...` (`src/app/[lang]/settings/access-logs/components/AccessLogsContent.tsx:18`) | 전용: `/api/v2/operations/access-logs` (`src/app/api/v2/operations/access-logs/route.ts:5`) | 쓰기 없음 (조회 및 이상징후 표출) | 레거시의존 |
  | `[lang]/settings/access-logs` | `src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx` | 옛 API · `POST /api/audit/access-log-reviews` (`src/app/[lang]/settings/access-logs/components/AccessLogReviewPanel.tsx:25`) | 대응 v2: **없음** (접속기록 점검결과 저장 전용 v2 라우트 부재) | 점검 결과 저장: `handleSubmit` → `POST /api/audit/access-log-reviews` | 레거시의존 |
  | `[lang]/settings/audit-logs` | `src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx` | **Firestore 직접** · `Companies/{company_code}/AuditLogs` getDocs (`src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx:65`) | 전용: `/api/v2/operations/audit` (`src/app/api/v2/operations/audit/route.ts:5`) | 쓰기 없음 (CCTV 감사 로그 조회 전용) | 레거시의존 |
  | `[lang]/settings/compliance/worm` | `src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx` | **Firestore 직접** · `Companies/{company_code}/WORM_Audit_Logs` onSnapshot (`src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx:30`) | 전용: `/api/v2/operations/audit` (`src/app/api/v2/operations/audit/route.ts:5`)<br>컴플라이언스: `/api/v2/operations/compliance` (`src/app/api/v2/operations/compliance/route.ts:4`) | 쓰기 없음 (WORM 감사로그 조회 및 CSV 내보내기; Postgres append-only 감사로 통합) | 레거시의존 |
  | `audit/access-log-reviews/route.ts` | `AccessLogReviewPanel.tsx:25` 호출; 접속기록 점검 이력 저장 | 대응 v2: **없음** (신설 필요: `POST /api/v2/operations/access-log-reviews`) | v2 서버 엔드포인트 부재로 Z-S 선행 필요. |
  | `audit/access-logs/route.ts` | `AccessLogsContent.tsx:18` 호출; 개인정보 접속 로그 조회 | `GET /api/v2/operations/access-logs` (`src/app/api/v2/operations/access-logs/route.ts:5`) | **v2 엔드포인트 구현 완료**. 클라이언트 훅 호출 전환 필요. |
