---
intent: "PGR37-ZU3 — 조사 보고서(ag-inv-zu/REPORT_AG-INV-ZU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/settings/privacy-requests/page.tsx"
  - "src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx"
  - "src/lib/privacy/index.ts"
  - "src/lib/privacy/stateMachine.ts"
  - "src/lib/privacy/pii.ts"
  - "src/lib/privacy/types.ts"
  - "src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx"
  - "tests/pg/w4_z_destruction.test.ts"
  - "tests/pg/pgr2c_legal_hold.test.ts"
  - "tests/pg/pgr2c_destruction_flow.test.ts"
  - "tests/pg/pgr2c_destruction_approval.test.ts"
  - "tests/pg/pgr2c_destruction_holds.test.ts"
  - "tests/pg/pgr8_r1_privacy.test.ts"
  - "tests/e2e/w4/z-server.spec.ts"
  - "src/app/api/settings/privacy-requests/route.test.ts"
  - "src/lib/privacy/privacy.test.ts"
  - "src/app/api/v2/operations/privacy-requests/route.ts"
  - "src/app/api/v2/destruction-jobs/route.ts"
  - "src/app/api/v2/legal-holds/route.ts"
  - "REPORT_PGR37-ZU3.md"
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

### 묶음 3: Z-U3 — 개인정보 처리요청(DSR)·법적보존·파기관리 연결 계약
- **intent**: DSR 개인정보 열람/정정/삭제 접수 화면을 `/api/v2/operations/privacy-requests`로 전환하고 법적보존 및 파기 작업 연동
- **owns**:
  - `src/app/[lang]/settings/privacy-requests/page.tsx`
  - `src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx`
  - `src/lib/privacy/index.ts`
  - `src/lib/privacy/stateMachine.ts`
  - `src/lib/privacy/pii.ts`
  - `src/lib/privacy/types.ts`
  - `src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx` (신규 제안)
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - `src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx:48`: '요청 접수' 버튼 (`POST /api/settings/privacy-requests`). 현재 `Idempotency-Key` 헤더 미전송(누락). 중복 클릭 시 동일 요청 건이 2건 이상 생성됨. 전환 시 고유 멱등키 주입 필수.
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `tests/pg/w4_z_destruction.test.ts`
  - `tests/pg/pgr2c_legal_hold.test.ts`
  - `tests/pg/pgr2c_destruction_flow.test.ts`
  - `tests/pg/pgr2c_destruction_approval.test.ts`
  - `tests/pg/pgr2c_destruction_holds.test.ts`
  - `tests/pg/pgr8_r1_privacy.test.ts`
  - `tests/e2e/w4/z-server.spec.ts`
  - `src/app/api/settings/privacy-requests/route.test.ts`
  - `src/lib/privacy/privacy.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should submit privacy request via /api/v2/operations/privacy-requests with idempotency key`
  - 단언:
    - `expect(postReqHeaders['Idempotency-Key']).toBeDefined()`
    - `expect(postRes.status).toBe(201)` (POST `/api/v2/operations/privacy-requests`)
    - `expect(postRes.body.privacy_request.request_no).toMatch(/^PR-/ )`
- **서버가 "없음"이라 막히는 항목**:
  - **없음** (서버 측 `src/app/api/v2/operations/privacy-requests/route.ts`, `src/app/api/v2/destruction-jobs/route.ts`, `src/app/api/v2/legal-holds/route.ts` 구현 완료).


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
  | `[lang]/settings/audit-logs` | `src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx` | **Firestore 직접** · `Companies/{company_code}/AuditLogs` getDocs (`src/app/[lang]/settings/audit-logs/components/AuditLogsContent.tsx:65`) | 전용: `/api/v2/operations/audit` (`src/app/api/v2/operations/audit/route.ts:5`) | 쓰기 없음 (CCTV 감사 로그 조회 전용) | 레거시의존 |
  | `[lang]/settings/backups` | `src/app/[lang]/settings/backups/components/BackupsContent.tsx` | 옛 API · `GET /api/settings/backups` (`src/app/[lang]/settings/backups/components/BackupsContent.tsx:39`)<br>옛 API · `POST /api/settings/backups` (`:55`) | 조회: `/api/v2/operations/backups` (`src/app/api/v2/operations/backups/route.ts:4`)<br>복구시험: `/api/v2/operations/backups/restore-drills` (`src/app/api/v2/operations/backups/restore-drills/route.ts:11`) | 백업 생성: `handleTriggerBackup` → `POST /api/v2/operations/backups` (`src/app/api/v2/operations/backups/route.ts:24`, **requireMfa**) | 레거시의존 |
  | `[lang]/settings/compliance` | `src/app/[lang]/settings/compliance/components/ComplianceContent.tsx` | **Firestore 직접** · `FeatureFlagContext.tsx:56`<br>로컬 메모리 데모 상태 (`src/app/[lang]/settings/compliance/components/ComplianceContent.tsx:47`) | 전용 리포트: `/api/v2/operations/compliance` (`src/app/api/v2/operations/compliance/route.ts:4`, **requireMfa**) | 클라이언트 메모리 상태 토글 및 UTF-8 BOM CSV 내보내기 | 레거시의존 |
  | `[lang]/settings/compliance/worm` | `src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx` | **Firestore 직접** · `Companies/{company_code}/WORM_Audit_Logs` onSnapshot (`src/app/[lang]/settings/compliance/worm/components/WormComplianceContent.tsx:30`) | 전용: `/api/v2/operations/audit` (`src/app/api/v2/operations/audit/route.ts:5`)<br>컴플라이언스: `/api/v2/operations/compliance` (`src/app/api/v2/operations/compliance/route.ts:4`) | 쓰기 없음 (WORM 감사로그 조회 및 CSV 내보내기; Postgres append-only 감사로 통합) | 레거시의존 |
  | `[lang]/settings` | `src/app/[lang]/settings/components/SettingsPageContent.tsx` | 파사드 훅 호출 · `src/hooks/useMydbSettings.ts:6`<br>탭 네비게이션 · `SettingsTabNav.tsx` | 설정 전용: `/api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:8`) | 탭 전환 및 자식 섹션 상태 위임 | 레거시의존 |
  | `[lang]/settings` | `src/hooks/settings/useAlarmSettings.ts` | **Firestore 직접** · `Companies/{company_code}` getDoc (`src/hooks/settings/useAlarmSettings.ts:21`)<br>옛 API · `POST /api/settings/alarms` (`:46`) | 전용 설정: `/api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:8`, `setting_key: 'alarm_settings'`) | 알람 설정 저장: `handleSaveAlarmSettings` → `POST /api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:20`) | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/AiCoinHistorySection.tsx` | v2 훅 호출 · `useV2List('ai-usage-ledgers')` (`src/components/settings/AiCoinHistorySection.tsx:26`) | 범용: `/api/v2/r/ai-usage-ledgers` (`src/app/api/v2/r/[resource]/route.ts:11`, **readOnly**) | 쓰기 없음 (AI 사용 내역 조회 전용) | **완료 (v2 단독)** |
  | `[lang]/settings` | `src/components/settings/useBranchIsolation.ts` | 옛 API · `GET /api/companies/branch-isolation` (`src/components/settings/useBranchIsolation.ts:29`)<br>옛 API · `POST /api/companies/branch-isolation` (`:60`) | 전용: `/api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:8, 20`) | 지점 분리 설정 저장: `POST /api/v2/operations/settings` | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/tabs/DataExportCard.tsx` | 옛 API · `GET /api/export/[entity]?format=...` (`src/components/settings/tabs/DataExportCard.tsx:17`) | 전용: `/api/v2/exports` (`src/app/api/v2/exports/route.ts:21`) | 원장 데이터 내보내기 다운로드 | 레거시의존 |
  | `[lang]/settings/privacy-requests` | `src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx` | 옛 API · `GET /api/settings/privacy-requests` (`src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx:24`)<br>옛 API · `POST /api/settings/privacy-requests` (`:48`) | 전용: `/api/v2/operations/privacy-requests` (`src/app/api/v2/operations/privacy-requests/route.ts:8, 22`)<br>범용: `/api/v2/r/privacy-requests`<br>파기/보존: `/api/v2/destruction-jobs`, `/api/v2/legal-holds` | 개인정보 권리행사(열람·정정·삭제·정지) 접수: `handleSubmit` → `POST /api/v2/operations/privacy-requests` | 레거시의존 |
  | `[lang]/settings/support-access` | `src/app/[lang]/settings/support-access/page.tsx` | 옛 API · `GET /api/settings/support-access` (`src/app/[lang]/settings/support-access/page.tsx:20`)<br>옛 API · `POST /api/settings/support-access` (`:38`)<br>옛 API · `DELETE /api/settings/support-access` (`:56`)<br>옛 API · `POST /api/settings/support-access/end` (`:66`) | 대리접속 승인: `POST /api/v2/impersonation/approvals` (`src/app/api/v2/impersonation/approvals/route.ts:11`)<br>세션 생성: `POST /api/v2/impersonation/sessions` (`src/app/api/v2/impersonation/sessions/route.ts:27`)<br>세션 종료: `POST /api/v2/impersonation/sessions/[id]/end` (`src/app/api/v2/impersonation/sessions/[id]/end/route.ts:6`)<br>범용: `/api/v2/r/support-access` | ① 승인코드 발급: `handleIssue` → `POST /api/v2/impersonation/approvals`<br>② 권한 회수: `handleRevoke` → 대응 v2 **없음** (승인 취소 라우트 부재)<br>③ 세션 종료: `handleTerminateSession` → `POST /api/v2/impersonation/sessions/[id]/end` | 레거시의존 |
  | `[lang]/support` | `src/app/[lang]/support/components/SupportContent.tsx` | **Firestore 직접** · `SupportTickets` onSnapshot (`src/app/[lang]/support/components/SupportContent.tsx:30`)<br>**Firestore 직접** · `SupportTickets` addDoc (`:65`)<br>**Firestore 직접** · `SupportTickets` deleteDoc (`:93`) | 전용: `/api/v2/operations/support` (`src/app/api/v2/operations/support/route.ts:8, 22`)<br>범용: `/api/v2/r/helpdesk-tickets` (`src/app/api/v2/r/[resource]/route.ts:11`) | ① 문의 접수: `handleSubmit` → `POST /api/v2/operations/support`<br>② 문의 삭제: `handleDelete` → 대응 v2 **없음** (티켓 취소/삭제 엔드포인트 부재) | 레거시의존 |
  | `[lang]/system-notices` | `src/app/[lang]/system-notices/components/SystemNoticesContent.tsx` | **Firestore 직접** · `SystemNotices` onSnapshot (`src/app/[lang]/system-notices/components/SystemNoticesContent.tsx:25`) | 전용: `/api/v2/operations/notices` (`src/app/api/v2/operations/notices/route.ts:8`)<br>범용: `/api/v2/r/system-notices` (`src/app/api/v2/r/[resource]/route.ts:11`) | 쓰기 없음 (활성 공지사항 조회 전용) | 레거시의존 |
  | `audit/access-log-reviews/route.ts` | `AccessLogReviewPanel.tsx:25` 호출; 접속기록 점검 이력 저장 | 대응 v2: **없음** (신설 필요: `POST /api/v2/operations/access-log-reviews`) | v2 서버 엔드포인트 부재로 Z-S 선행 필요. |
  | `audit/access-logs/route.ts` | `AccessLogsContent.tsx:18` 호출; 개인정보 접속 로그 조회 | `GET /api/v2/operations/access-logs` (`src/app/api/v2/operations/access-logs/route.ts:5`) | **v2 엔드포인트 구현 완료**. 클라이언트 훅 호출 전환 필요. |
  | `audit/retention-override/route.ts` | 데이터 보존 기한 예외 연장 처리 | `POST /api/v2/legal-holds` (`src/app/api/v2/legal-holds/route.ts:19`) | 법적보존(Legal Hold) 생성 라우트로 완벽히 대체 가능. |
  | `audit/worm/route.ts` | WORM 감사 로그 조회 및 검증 | `GET /api/v2/operations/audit` (`src/app/api/v2/operations/audit/route.ts:5`) | Postgres append-only 감사 테이블(`app.audit_event`)로 대체. |
  | `export/[entity]/route.ts` | `DataExportCard.tsx:17` 호출; 품목, 고객사, 전표 NDJSON/CSV 내보내기 | `GET /api/v2/exports` (`src/app/api/v2/exports/route.ts:21`) | **v2 엔드포인트 구현 완료**. 클라이언트 엔드포인트 매핑 전환 필요. |
  | `settings/alarms/route.ts` | `useAlarmSettings.ts:46` 호출; 비정상 수량 등 알람 임계값 저장 | `POST /api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:20`) | `setting_key: 'alarm_settings'` 형태로 v2 범용 설정에 매핑 가능. |
  | `settings/api-keys/[id]/route.ts` | `useApiKeys.ts:93` 호출; 공개 REST API 키 단건 삭제/폐기 | 대응 v2: **없음** (공개 API 키 전용 v2 라우트 부재) | Z-S 계약으로 v2 엔드포인트 신설 필요. |
  | `settings/api-keys/route.ts` | `useApiKeys.ts:42, 67` 호출; API 키 목록 조회 및 신규 발급 | 대응 v2: **없음** (공개 API 키 전용 v2 라우트 부재) | Z-S 계약으로 v2 엔드포인트 신설 필요. |
  | `settings/backups/route.ts` | `BackupsContent.tsx:39, 55` 호출; 수동 백업 트리거 및 이력 | `GET /api/v2/operations/backups`, `POST /api/v2/operations/backups` (`route.ts:4, 24`) | **v2 엔드포인트 구현 완료**. 클라이언트 호출 전환 필요. |
  | `settings/compliance/route.ts` | `ComplianceContent.tsx` 연동용; 컴플라이언스 진단 결과 조회 | `GET /api/v2/operations/compliance` (`src/app/api/v2/operations/compliance/route.ts:4`) | **v2 엔드포인트 구현 완료**. 클라이언트 호출 전환 필요. |
  | `settings/integrations/route.ts` | `IntegrationCenterCard.tsx:104` 호출; 외부 서비스 연동 상태 | `GET /api/v2/operations/settings` (`setting_key: 'integrations'`) | 범용 회사 설정 조회로 매핑 가능. |
