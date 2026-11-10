---
intent: "PGR37-ZU6 — 조사 보고서(ag-inv-zu/REPORT_AG-INV-ZU.md)의 해당 묶음 절을 그대로 이행: 화면·서버를 v2 로 실제 연결하고 실패하는 시험부터."
risk: medium
bundle: "W4 화면 연결 — 조사 보고서가 컴포넌트 3~6개 단위로 나눈 묶음 하나."
owns:
  - "src/app/[lang]/settings/page.tsx"
  - "src/app/[lang]/settings/components/SettingsPageContent.tsx"
  - "src/components/settings/tabs/WorkspaceTabContent.tsx"
  - "src/components/settings/tabs/IntegrationCenterCard.tsx"
  - "src/components/settings/tabs/DataExportCard.tsx"
  - "src/components/settings/tabs/SecurityTabContent.tsx"
  - "src/components/settings/BranchIsolationSection.tsx"
  - "src/components/settings/useBranchIsolation.ts"
  - "src/components/settings/AlarmCenterSection.tsx"
  - "src/components/settings/CapacityPolicySection.tsx"
  - "src/components/settings/ProcurementPolicySection.tsx"
  - "src/components/settings/integrations/ApiKeysPanel.tsx"
  - "src/components/settings/integrations/useApiKeys.ts"
  - "src/components/settings/integrations/WebhooksPanel.tsx"
  - "src/components/settings/integrations/useWebhooks.ts"
  - "src/hooks/settings/useAlarmSettings.ts"
  - "src/hooks/settings/useCompanyProfile.ts"
  - "src/components/settings/__tests__/workspace_settings.ui.test.tsx"
  - "src/app/[lang]/settings/__tests__/aiSettings.ui.test.tsx"
  - "src/components/settings/branchIsolationSection.logic.test.ts"
  - "src/components/settings/integrations/SecretRevealModal.test.ts"
  - "src/components/settings/integrations/WebhookCreateModal.test.ts"
  - "src/app/api/settings/alarms/route.test.ts"
  - "src/app/api/settings/api-keys/route.test.ts"
  - "src/app/api/settings/webhooks/route.test.ts"
  - "src/app/api/export/[entity]/route.test.ts"
  - "src/lib/webhooks/webhookAdmin.test.ts"
  - "src/lib/webhooks/webhookCrypto.test.ts"
  - "src/lib/webhooks/webhookDelivery.test.ts"
  - "tests/rules/settingsApisPrivate.rules.test.ts"
  - "REPORT_PGR37-ZU6.md"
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

### 묶음 6: Z-U6 — 통합 워크스페이스·회사설정·API키·웹훅 연결 계약
- **intent**: 메인 설정 페이지의 회사 프로필, 알람, 지점 분리, API 키, 웹훅, 원장 내보내기 폼을 기구현된 `/api/v2/operations/settings` 및 `/api/v2/exports`로 전환
- **owns**:
  - `src/app/[lang]/settings/page.tsx`
  - `src/app/[lang]/settings/components/SettingsPageContent.tsx`
  - `src/components/settings/tabs/WorkspaceTabContent.tsx`
  - `src/components/settings/tabs/IntegrationCenterCard.tsx`
  - `src/components/settings/tabs/DataExportCard.tsx`
  - `src/components/settings/tabs/SecurityTabContent.tsx`
  - `src/components/settings/BranchIsolationSection.tsx`
  - `src/components/settings/useBranchIsolation.ts`
  - `src/components/settings/AlarmCenterSection.tsx`
  - `src/components/settings/CapacityPolicySection.tsx`
  - `src/components/settings/ProcurementPolicySection.tsx`
  - `src/components/settings/integrations/ApiKeysPanel.tsx`
  - `src/components/settings/integrations/useApiKeys.ts`
  - `src/components/settings/integrations/WebhooksPanel.tsx`
  - `src/components/settings/integrations/useWebhooks.ts`
  - `src/hooks/settings/useAlarmSettings.ts`
  - `src/hooks/settings/useCompanyProfile.ts`
  - `src/components/settings/__tests__/workspace_settings.ui.test.tsx` (신규 제안)
- **이 화면에 있는 쓰기 버튼과 지금 멱등키 처리**:
  - `src/hooks/settings/useAlarmSettings.ts:46`: '알람 설정 저장' 버튼 (`POST /api/settings/alarms`). `Idempotency-Key` 누락.
  - `src/components/settings/useBranchIsolation.ts:60`: '지점별 데이터 분리 설정' 버튼 (`POST /api/companies/branch-isolation`). `Idempotency-Key` 누락.
  - `src/hooks/settings/useCompanyProfile.ts:75`: '회사 프로필 저장' 버튼 (`POST /api/companies/profile`). `Idempotency-Key` 누락.
  - `src/components/settings/integrations/useApiKeys.ts:67`: 'API 키 생성' 버튼 (`POST /api/settings/api-keys`). `Idempotency-Key` 누락.
  - `src/components/settings/integrations/useWebhooks.ts:70`: '웹훅 등록' 버튼 (`POST /api/settings/webhooks`). `Idempotency-Key` 누락.
  - `src/components/settings/tabs/DataExportCard.tsx:17`: '데이터 내보내기' 버튼 (`GET /api/export/...`). 다운로드 조회.
  - 전환 시: `POST /api/v2/operations/settings` 호출 시 동일 작업 키를 전달하여 설정 갱신 멱등성 보장.
- **이 화면이 쓰는 기존 시험 파일 목록**:
  - `src/app/[lang]/settings/__tests__/aiSettings.ui.test.tsx`
  - `src/components/settings/branchIsolationSection.logic.test.ts`
  - `src/components/settings/integrations/SecretRevealModal.test.ts`
  - `src/components/settings/integrations/WebhookCreateModal.test.ts`
  - `src/app/api/settings/alarms/route.test.ts`
  - `src/app/api/settings/api-keys/route.test.ts`
  - `src/app/api/settings/webhooks/route.test.ts`
  - `src/app/api/export/[entity]/route.test.ts`
  - `src/lib/webhooks/webhookAdmin.test.ts`
  - `src/lib/webhooks/webhookCrypto.test.ts`
  - `src/lib/webhooks/webhookDelivery.test.ts`
  - `tests/rules/settingsApisPrivate.rules.test.ts`
- **실패하는 시험 후보**:
  - 이름: `should save company setting via /api/v2/operations/settings with idempotency key and trigger export via /api/v2/exports`
  - 단언:
    - `expect(postSettingRes.status).toBe(200)` (POST `/api/v2/operations/settings`)
    - `expect(settingHeaders['Idempotency-Key']).toBeDefined()`
    - `expect(exportRes.status).toBe(200)` (GET `/api/v2/exports`)
- **서버가 "없음"이라 막히는 항목**:
  - 공개 REST API 키 발급/폐기 및 웹훅 관리 전용 v2 엔드포인트 부재 (Z-S 선행 필요).


## 금지
- 기능·분기·라우트 삭제, 항상 503, 단언 삭제·완화, 시험 제한 시간 늘리기, 요청과 무관하게 성공을 주는 가짜 fetch.
- owns 밖 파일 수정, 커밋, 공용 클라이언트 src/lib/v2/client.ts 수정.
- 새 파일 200줄 초과(line-guard) — 시험은 새 파일로 나눈다.
- 화면 시험을 수집 경로 밖(tests/ui, tests/finance 등)에 두는 것. vitest.ui.config.mts:10-16 이 모으는 곳은 src/components/**/__tests__/*.ui.test.tsx·src/app/**/__tests__/*.ui.test.tsx 다. 전체 UI 실행 원문에 새 시험 파일 이름이 찍혀야 한다.
- tests/e2e 의 page.route 가 메서드·x-company-id 를 보지 않고 성공을 주는 것, route 처리기 안 expect.
- 시험 안에서 ALTER TABLE·CREATE·DROP 로 표 구조를 바꿔 통과시키는 것, 등록부·전수 시험에서 검사 대상을 필터로 빼는 것, v2 요청이 실패하면 옛 경로(/api/... v1·Firestore)로 조용히 넘어가는 대체 동작.
- v2 로 바꾼 쓰기 요청의 멱등키를 클릭마다 새로 만드는 것(같은 작업의 재시도는 같은 Idempotency-Key — v2Fetch 에 headers 로 넘긴다). useEffect·useCallback 의존성에 번역 함수 t 나 appUser 객체를 통째로 넣는 것(값으로 좁힌다).
- 아래 옛 데이터 출처 줄(조사 보고서 대조표)을 그대로 남긴 채 통과시키는 것. 각 줄은 v2 엔드포인트 호출로 바뀌어야 한다:
  | `[lang]/settings` | `src/app/[lang]/settings/components/SettingsPageContent.tsx` | 파사드 훅 호출 · `src/hooks/useMydbSettings.ts:6`<br>탭 네비게이션 · `SettingsTabNav.tsx` | 설정 전용: `/api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:8`) | 탭 전환 및 자식 섹션 상태 위임 | 레거시의존 |
  | `[lang]/settings` | `src/hooks/settings/useAlarmSettings.ts` | **Firestore 직접** · `Companies/{company_code}` getDoc (`src/hooks/settings/useAlarmSettings.ts:21`)<br>옛 API · `POST /api/settings/alarms` (`:46`) | 전용 설정: `/api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:8`, `setting_key: 'alarm_settings'`) | 알람 설정 저장: `handleSaveAlarmSettings` → `POST /api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:20`) | 레거시의존 |
  | `[lang]/settings` | `src/hooks/settings/useCompanyProfile.ts` | 옛 API · `GET /api/companies/profile` (`src/hooks/settings/useCompanyProfile.ts:40`)<br>옛 API · `POST /api/companies/profile` (`:75`) | 범용: `/api/v2/r/parties` 또는 전용 설정 `/api/v2/operations/settings` (`setting_key: 'company_profile'`) | 프로필 저장: `handleSave` → `POST /api/v2/operations/settings` | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/AlarmCenterSection.tsx` | `useFcmToken` 훅 호출 (`src/components/settings/AlarmCenterSection.tsx:28`) | 브라우저 Notification API + FCM | FCM 권한 요청 및 비정상 수량 임계값 UI | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/BranchIsolationSection.tsx` | `useBranchIsolation` 훅 호출 (`src/components/settings/BranchIsolationSection.tsx:17`) | 전용: `/api/v2/operations/settings` (`setting_key: 'branch_isolation'`) | 지점별 데이터 분리 활성화/비활성화 | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/useBranchIsolation.ts` | 옛 API · `GET /api/companies/branch-isolation` (`src/components/settings/useBranchIsolation.ts:29`)<br>옛 API · `POST /api/companies/branch-isolation` (`:60`) | 전용: `/api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:8, 20`) | 지점 분리 설정 저장: `POST /api/v2/operations/settings` | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/CapacityPolicySection.tsx` | 옛 API · `GET /api/inventory/settings/capacity-policy` (`src/components/settings/CapacityPolicySection.tsx:19`)<br>옛 API · `PUT /api/inventory/settings/capacity-policy` (`:40`) | 전용: `/api/v2/operations/settings` (`setting_key: 'capacity_policy'`) | 용량 초과 정책 저장: `POST /api/v2/operations/settings` | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/ProcurementPolicySection.tsx` | 옛 API · `GET /api/scm/settings/procurement` (`src/components/settings/ProcurementPolicySection.tsx:19`)<br>옛 API · `PUT /api/scm/settings/procurement` (`:40`) | 전용: `/api/v2/operations/settings` (`setting_key: 'procurement_policy'`) | 발주 승인 정책 저장: `POST /api/v2/operations/settings` | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/integrations/ApiKeysPanel.tsx` | `useApiKeys` 훅 호출 (`src/components/settings/integrations/ApiKeysPanel.tsx:14`) | 대응 v2: **없음** (REST API 키 발급/폐기 전용 v2 엔드포인트 미구현) | API 키 생성/삭제 위임 | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/integrations/useApiKeys.ts` | 옛 API · `GET /api/settings/api-keys` (`src/components/settings/integrations/useApiKeys.ts:42`)<br>옛 API · `POST /api/settings/api-keys` (`:67`)<br>옛 API · `DELETE /api/settings/api-keys/[id]` (`:93`) | 대응 v2: **없음** (공개 API 키 관리 전용 v2 라우트 부재) | ① 키 발급: `createKey` → `POST /api/settings/api-keys`<br>② 키 폐기: `revokeKey` → `DELETE /api/settings/api-keys/[id]` | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/integrations/WebhooksPanel.tsx` | `useWebhooks` 훅 호출 (`src/components/settings/integrations/WebhooksPanel.tsx:18`) | 대응 v2: **없음** (웹훅 엔드포인트 관리 전용 v2 엔드포인트 미구현) | 웹훅 생성/테스트/재전송 위임 | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/integrations/useWebhooks.ts` | 옛 API · `GET /api/settings/webhooks` (`src/components/settings/integrations/useWebhooks.ts:46`)<br>옛 API · `POST /api/settings/webhooks` (`:70`)<br>옛 API · `DELETE /api/settings/webhooks/[id]` (`:95`)<br>옛 API · `PATCH /api/settings/webhooks/[id]` (`:114`)<br>옛 API · `POST /api/settings/webhooks/[id]/test` (`:140`)<br>옛 API · `POST /api/settings/webhooks/deliveries/[deliveryId]/resend` (`:166`) | 대응 v2: **없음** (웹훅 발송 및 재시도 엔진 전용 v2 부재) | ① 웹훅 등록: `createEndpoint` → `POST`<br>② 웹훅 삭제: `deleteEndpoint` → `DELETE`<br>③ 상태 변경: `updateEndpoint` → `PATCH`<br>④ 테스트 발송: `testEndpoint` → `POST`<br>⑤ 재전송: `resendDelivery` → `POST` | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/tabs/DataExportCard.tsx` | 옛 API · `GET /api/export/[entity]?format=...` (`src/components/settings/tabs/DataExportCard.tsx:17`) | 전용: `/api/v2/exports` (`src/app/api/v2/exports/route.ts:21`) | 원장 데이터 내보내기 다운로드 | 레거시의존 |
  | `[lang]/settings` | `src/components/settings/tabs/IntegrationCenterCard.tsx` | 옛 API · `GET /api/settings/integrations` (`src/components/settings/tabs/IntegrationCenterCard.tsx:104`) | 전용: `/api/v2/operations/settings` (`setting_key: 'integrations'`) | 연동 현황 조회 | 레거시의존 |
  | `export/[entity]/route.ts` | `DataExportCard.tsx:17` 호출; 품목, 고객사, 전표 NDJSON/CSV 내보내기 | `GET /api/v2/exports` (`src/app/api/v2/exports/route.ts:21`) | **v2 엔드포인트 구현 완료**. 클라이언트 엔드포인트 매핑 전환 필요. |
  | `settings/alarms/route.ts` | `useAlarmSettings.ts:46` 호출; 비정상 수량 등 알람 임계값 저장 | `POST /api/v2/operations/settings` (`src/app/api/v2/operations/settings/route.ts:20`) | `setting_key: 'alarm_settings'` 형태로 v2 범용 설정에 매핑 가능. |
  | `settings/api-keys/[id]/route.ts` | `useApiKeys.ts:93` 호출; 공개 REST API 키 단건 삭제/폐기 | 대응 v2: **없음** (공개 API 키 전용 v2 라우트 부재) | Z-S 계약으로 v2 엔드포인트 신설 필요. |
  | `settings/api-keys/route.ts` | `useApiKeys.ts:42, 67` 호출; API 키 목록 조회 및 신규 발급 | 대응 v2: **없음** (공개 API 키 전용 v2 라우트 부재) | Z-S 계약으로 v2 엔드포인트 신설 필요. |
  | `settings/integrations/route.ts` | `IntegrationCenterCard.tsx:104` 호출; 외부 서비스 연동 상태 | `GET /api/v2/operations/settings` (`setting_key: 'integrations'`) | 범용 회사 설정 조회로 매핑 가능. |
  | `settings/webhooks/[id]/route.ts` | `useWebhooks.ts:95, 114` 호출; 웹훅 엔드포인트 수정/삭제 | 대응 v2: **없음** | Z-S 계약으로 신설 필요. |
  | `settings/webhooks/[id]/test/route.ts` | `useWebhooks.ts:140` 호출; 웹훅 핑/테스트 페이로드 발송 | 대응 v2: **없음** | Z-S 계약으로 신설 필요. |
  | `settings/webhooks/deliveries/[deliveryId]/resend/route.ts` | `useWebhooks.ts:166` 호출; 개별 실패 웹훅 재전송 | 대응 v2: **없음** | Z-S 계약으로 신설 필요. |
  | `settings/webhooks/route.ts` | `useWebhooks.ts:46, 70` 호출; 웹훅 목록 조회 및 신규 등록 | 대응 v2: **없음** | Z-S 계약으로 신설 필요. |
