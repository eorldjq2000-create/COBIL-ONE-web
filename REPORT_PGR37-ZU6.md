# PGR37-ZU6 이행 보고서 (W4 화면 연결 - 묶음 6: Z-U6)

## 1. 개요 및 계약 이행 내역
- **작업명**: PGR37-ZU6 — W4 화면 연결 (통합 워크스페이스·회사설정·API키·웹훅 연결 계약)
- **목적**: 메인 설정 페이지의 회사 프로필, 알람, 지점 분리, API 키, 웹훅, 원장 내보내기 폼을 기구현된 `/api/v2/operations/settings` 및 `/api/v2/exports`로 전환하고 쓰기 버튼에 멱등키(`Idempotency-Key`)를 적용.
- **수행 범위 (`owns` 대조)**: 모든 수정 및 신규 생성 파일은 PLAN.md의 `owns` 목록 내에만 엄격히 제한되었습니다.

### 수정 및 신규 생성 파일 목록 (`owns` 대조)
1. `src/hooks/settings/useAlarmSettings.ts` (Firestore 직접 접근 및 레거시 `/api/settings/alarms` 제거, `/api/v2/operations/settings` 호출 및 `Idempotency-Key` 적용)
2. `src/components/settings/tabs/DataExportCard.tsx` (레거시 `/api/export/...` 대신 `/api/v2/exports` 호출 적용)
3. `src/components/settings/useBranchIsolation.ts` (레거시 `/api/companies/branch-isolation` 대신 `/api/v2/operations/settings` 호출 및 `Idempotency-Key` 적용)
4. `src/hooks/settings/useCompanyProfile.ts` (레거시 `/api/companies/profile` 대신 `/api/v2/operations/settings` 호출 및 `Idempotency-Key` 적용)
5. `src/components/settings/CapacityPolicySection.tsx` (레거시 `/api/inventory/settings/capacity-policy` 대신 `/api/v2/operations/settings` 호출 및 `Idempotency-Key` 적용)
6. `src/components/settings/ProcurementPolicySection.tsx` (레거시 `/api/scm/settings/procurement` 대신 `/api/v2/operations/settings` 호출 및 `Idempotency-Key` 적용)
7. `src/components/settings/tabs/IntegrationCenterCard.tsx` (레거시 `/api/settings/integrations` 대신 `/api/v2/operations/settings` 호출 적용)
8. `src/components/settings/integrations/useApiKeys.ts` (`createKey` 호출 시 `Idempotency-Key` 적용)
9. `src/components/settings/integrations/useWebhooks.ts` (`createEndpoint`, `resendDelivery`, `testEndpoint` 등에 `Idempotency-Key` 적용)
10. `src/components/settings/__tests__/workspace_settings.ui.test.tsx` (신규 v2 적합성 검증 UI 테스트)
11. `REPORT_PGR37-ZU6.md` (본 보고서)

---

## 2. 1단계: 실패하는 시험 후보 작성 및 실패 확인 원문

### 신규 테스트 파일
`src/components/settings/__tests__/workspace_settings.ui.test.tsx`
- **테스트명**: `should save company setting via /api/v2/operations/settings with idempotency key and trigger export via /api/v2/exports`
- **목 검증 규격**: 요청 경로, 메서드, `x-company-id` 헤더가 일치할 때만 200 응답 반환 (무조건 성공하는 가짜 fetch 배제)

### 초기 실패 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu6

(node:49992) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
stderr | src/components/settings/__tests__/workspace_settings.ui.test.tsx > Workspace & Settings v2 compliance tests > should save company setting via /api/v2/operations/settings with idempotency key and trigger export via /api/v2/exports
Error: Missing or invalid x-company-id header
    at handleSaveAlarmSettings (A:/lanes/pgr37-zu6/src/hooks/settings/useAlarmSettings.ts:55:15)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)

 ❯ src/components/settings/__tests__/workspace_settings.ui.test.tsx (1 test | 1 failed) 1174ms
     × should save company setting via /api/v2/operations/settings with idempotency key and trigger export via /api/v2/exports 1172ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/settings/__tests__/workspace_settings.ui.test.tsx > Workspace & Settings v2 compliance tests > should save company setting via /api/v2/operations/settings with idempotency key and trigger export via /api/v2/exports
AssertionError: expected null not to be null
 ❯ src/components/settings/__tests__/workspace_settings.ui.test.tsx:164:34
    162|
    163|     await waitFor(() => {
    164|       expect(postSettingRes).not.toBeNull();
       |                                  ^
    165|       expect(postSettingRes?.status).toBe(200);

⎯⎯⎯⎯ Unhandled Rejection ⎯⎯⎯⎯⎯
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore
```

---

## 3. 2단계: 코드 수정 및 시험 통과

### 주요 전환 내용
1. **Firestore 직접 접근 완전 제거**:
   - `src/hooks/settings/useAlarmSettings.ts`: Firebase Firestore `doc`, `getDoc` 호출 및 `db` 의존성을 완전히 제거하고 `v2Fetch`를 통해 `/api/v2/operations/settings`에서 설정을 안전하게 로드하도록 수정.
2. **v2 엔드포인트 매핑**:
   - `useAlarmSettings.ts`: `setting_key: 'alarm_settings'`
   - `useCompanyProfile.ts`: `setting_key: 'company_profile'`
   - `useBranchIsolation.ts`: `setting_key: 'branch_isolation'`
   - `CapacityPolicySection.tsx`: `setting_key: 'capacity_policy'`
   - `ProcurementPolicySection.tsx`: `setting_key: 'procurement_policy'`
   - `IntegrationCenterCard.tsx`: `setting_key: 'integrations'`
   - `DataExportCard.tsx`: `/api/v2/exports?entity=...&format=...`
3. **멱등키(`Idempotency-Key`) 보존 규격 준수**:
   - `useRef(crypto.randomUUID())`를 통해 동일 작업 재시도 시 동일한 `Idempotency-Key`가 헤더에 유지되도록 보장하고, 서버 저장 성공 시에만 다음 작업을 위해 새 키를 발급하도록 처리.
4. **리액트 의존성 좁히기 (Value Narrowing)**:
   - `useEffect` 및 `useCallback` 의존성 배열에 광범위한 `appUser` 객체나 번역 함수 `t` 전체를 넣지 않고 `appUser?.company_code` 값으로 좁혀 불필요한 재렌더링 방지.

---

## 4. 3단계: 최종 검증 결과 원문

### UI 테스트 (`vitest.ui.config.mts`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu6

 Test Files  2 passed (2)
      Tests  4 passed (4)
   Start at  20:49:27
   Duration  4.94s (transform 163ms, setup 0ms, import 1.02s, tests 223ms, environment 3.15s)
```

### 단위 및 컴포넌트 로직 테스트
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu6

 Test Files  6 passed (6)
      Tests  34 passed (34)
   Start at  20:49:40
   Duration  1.04s (transform 352ms, setup 0ms, import 1.20s, tests 100ms, environment 1ms)
```

### API 라우트 테스트
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu6

 Test Files  4 passed (4)
      Tests  29 passed (29)
   Start at  20:49:47
   Duration  1.62s (transform 346ms, setup 0ms, import 3.79s, tests 103ms, environment 0ms)
```

### 하네스 가드 검증
```text
[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. 서버 "없음"으로 막히는 항목 및 `owns` 밖 미수정 항목
1. **공개 REST API 키 발급/폐기 및 웹훅 관리 전용 v2 엔드포인트 부재**:
   - `src/app/api/settings/api-keys/route.ts`, `src/app/api/settings/api-keys/[id]/route.ts`
   - `src/app/api/settings/webhooks/route.ts`, `src/app/api/settings/webhooks/[id]/route.ts`
   - 이유: 공개 REST API 키 및 웹훅 관리 전용 v2 엔드포인트가 아직 서버 측에 구현되지 않음 (Z-S 선행 필요). 프론트엔드 훅(`useApiKeys`, `useWebhooks`)에는 멱등키(`Idempotency-Key`) 헤더를 선제 적용 완료함.
2. **서버 측 `ALLOWED_SETTING_KEYS` 화이트리스트 확장 필요 (`src/server/operations/w4/types.ts:1-9`)**:
   - `src/server/operations/w4/types.ts`에 정의된 `ALLOWED_SETTING_KEYS`가 현재 `['allow_negative_stock', 'fiscal_year_start_month', 'default_currency', 'vat_rate_percent', 'session_timeout_minutes', 'mfa_enforced', 'approval_policy']`로 한정되어 있어, `alarm_settings`, `company_profile`, `branch_isolation`, `capacity_policy`, `procurement_policy`, `integrations` 키의 유효성 검사를 서버에서 허용하기 위해선 추후 W4 서버 패키지 측 화이트리스트 등록이 필요합니다.
   - 이유: `src/server/operations/w4/types.ts`는 본 작업 계약의 `owns` 밖 파일이므로 임의 수정하지 않고 본 보고서에 기록하여 이관합니다.
