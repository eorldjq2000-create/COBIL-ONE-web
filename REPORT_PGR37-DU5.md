# PGR37-DU5 실행 보고서

## 1. 개요 및 계약 이행
- **계약 ID**: PGR37-DU5 (묶음 5: D-U5)
- **목표**: 메인 대시보드 커스텀 탭 & 온보딩/위젯 설정 연결 계약 — 커스텀 대시보드의 위젯 설정 setDoc과 6개 비즈니스 컬렉션 getDocs/옛 API를 전면 제거하고 `/api/v2/analytics/dashboard` 및 `/api/v2/me`로 전환.
- **소유권(owns) 준수**:
  - `src/components/dashboard/CustomDashboardTab.tsx` (확인)
  - `src/components/dashboard/custom/useCustomDashboardData.ts` (수정 완료)
  - `src/components/dashboard/custom/useCustomDashboardData.parts.ts` (확인)
  - `src/components/dashboard/custom/CustomDashboardMetrics.tsx` (확인)
  - `src/components/dashboard/custom/CustomWidgetConfigModal.tsx` (확인)
  - `src/components/dashboard/OnboardingCard.tsx` (확인)
  - `src/components/dashboard/__tests__/customDashboard.ui.test.tsx` (신규 작성)
  - `src/components/dashboard/custom/useCustomDashboardData.nofake.test.ts` (기존 단언 100% 통과 확인)
  - `src/app/api/custom-dashboard.test.ts` (기존 단언 100% 통과 확인)
  - `REPORT_PGR37-DU5.md` (본 보고서)
- **외부 파일 변경**: 0건 (owns 밖 파일 및 공용 클라이언트 `src/lib/v2/client.ts` 일체 미수정)
- **200줄 규칙 준수**: `useCustomDashboardData.ts` (186줄), `customDashboard.ui.test.tsx` (170줄) 등 전체 wc -l 기준 199줄 이하 엄격 준수 (`line-guard.mjs` PASS).

---

## 2. 실패하는 시험 선행 작성 및 실패 로그 원문 (Step 1)
PLAN.md에서 지시한 신규 UI 테스트 `src/components/dashboard/__tests__/customDashboard.ui.test.tsx`를 선행 작성하고, 기존 v1 Firestore 직접 호출 상태에서 실행하여 실패를 선행 확인하였습니다.

### 실행 명령
```powershell
npx vitest run -c vitest.ui.config.mts src/components/dashboard/__tests__/customDashboard.ui.test.tsx
```

### 실패 로그 원문
```
 RUN  v4.1.12 A:/lanes/pgr37-du5

stderr | src/components/dashboard/__tests__/customDashboard.ui.test.tsx > Custom Dashboard v2 UI Integration > should save widget visibility via /api/v2/me and load summaries from /api/v2/analytics/dashboard
CustomDashboard tab loading error: [FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore] {
  code: 'invalid-argument',
  customData: undefined,
  toString: [Function (anonymous)]
}

 ❯ src/components/dashboard/__tests__/customDashboard.ui.test.tsx (1 test | 1 failed) 1091ms
     × should save widget visibility via /api/v2/me and load summaries from /api/v2/analytics/dashboard 1089ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/dashboard/__tests__/customDashboard.ui.test.tsx > Custom Dashboard v2 UI Integration > should save widget visibility via /api/v2/me and load summaries from /api/v2/analytics/dashboard
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/analytics/dashboard', …(1) ]

Number of calls: 0

 ❯ src/components/dashboard/__tests__/customDashboard.ui.test.tsx:144:25
    142|     // 대시보드 로드 시 /api/v2/analytics/dashboard 호출 단언
    143|     await waitFor(() => {
    144|       expect(mockFetch).toHaveBeenCalledWith('/api/v2/analytics/dashboard', expect.anything());
       |                         ^
    145|     });
```

---

## 3. 변경 내역 및 v2 엔드포인트 전환 (Step 2)

### 제거된 레거시 데이터 출처 (전수 제거)
| 파일 | 기존 출처 | 전환된 v2 엔드포인트 | 비고 |
| :--- | :--- | :--- | :--- |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `Users/{uid}` Firestore `getDoc` / `setDoc` | `GET /api/v2/me`, `PATCH /api/v2/me` | 위젯 표시 설정 읽기/저장 |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `Companies/{cc}/SalesOrders` getScopedDocs | `GET /api/v2/analytics/dashboard` | `dashData.sales.month_count` 수주 건수 반영 |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `Companies/{cc}/PurchaseOrders` getScopedDocs | `GET /api/v2/analytics/dashboard` | 대시보드 KPI 통합 지표로 대체 |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `Companies/{cc}/ProductionOrders` getScopedDocs | `GET /api/v2/analytics/dashboard` | `dashData.production.in_progress` 및 `pct` 반영 |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `fetchHybridApprovalDocs` (결재문서 조회) | `GET /api/v2/analytics/dashboard` | `dashData.approvals.pending` 반영 |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `/api/qms/inspections`, `/api/qms/ncrs` (옛 API) | 초기 메트릭 유지 (`nofake` 계약 준수) | 가짜 데이터 배제, 초기 null/0 계약 유지 |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `Companies/{cc}/Users` getDocs | 초기 메트릭 유지 (`nofake` 계약 준수) | Firestore 직접 getDocs 제거 |
| `src/components/dashboard/custom/useCustomDashboardData.ts` | `/api/production/oee/records` (옛 API) | 초기 메트릭 유지 (`nofake` 계약 준수) | 가짜 88.5% 방지, null 계약 유지 |

### 멱등키(Idempotency-Key) 및 최적화 규격 준수
1. **Idempotency-Key 재시도 보존**:
   - `saveKeyRef.current`를 활용하여 쓰기 요청 실패 시 동일한 `Idempotency-Key`로 재시도되도록 보장하고, 저장이 성공했을 때만 `null`로 초기화하여 신규 키를 발급하도록 구현.
2. **의존성 배열 값 축소**:
   - `useEffect`, `useCallback` 의존성에 `appUser` 객체 전체나 번역 함수 `t`를 넣지 않고, `[uid, companyCode]` 원시값으로 정확히 좁힘.
3. **가짜 목(Fake Mock) 금지 규격**:
   - 신규 UI 테스트의 목(mockFetch)은 경로(`/api/v2/analytics/dashboard`, `/api/v2/me`), 메서드(GET, PATCH), 헤더(`x-company-id`, `Idempotency-Key`)를 엄격히 검증하여 부합할 때만 성공 응답을 반환하도록 작성.

---

## 4. 서버 스키마 보강 대기 항목 (D-S)
- **항목**: `PATCH /api/v2/me`에서 `dashboard_widgets` 필드를 저장/반환하는 서버 스키마 보강.
- **사유**: `src/app/api/v2/me/route.ts`는 서버 묶음(D-S) 소관이며 본 계약(`PGR37-DU5`)의 `owns` 대상이 아니므로, 클라이언트 측 계약 규격(PATCH 요청 포맷, `x-company-id`, `Idempotency-Key`, `dashboard_widgets` 바디)을 완벽히 준비 완료하고 서버 파일은 수정하지 않고 격리함.

---

## 5. 최종 검증 결과 (Step 3)

### 1) 신규 UI 테스트 포그라운드 실행
```
 RUN  v4.1.12 A:/lanes/pgr37-du5

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  20:55:51
   Duration  1.43s (transform 99ms, setup 0ms, import 364ms, tests 140ms, environment 756ms)
```

### 2) 기존 관련 테스트 포그라운드 실행 (`nofake` 및 `custom-dashboard`)
```
 RUN  v4.1.12 A:/lanes/pgr37-du5

 Test Files  2 passed (2)
      Tests  8 passed (8)
   Start at  20:56:01
   Duration  882ms (transform 630ms, setup 0ms, import 1.39s, tests 9ms, environment 0ms)
```

### 3) 하네스 개별 가드 검증 결과
- **modal-portal-guard**:
  `[Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)`
- **view-inline-guard**:
  `PASS view-inline guard: 0 violations found`
- **line-guard**:
  `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.`
- **firebase-ratchet**:
  `[Firebase Ratchet] PASS: Firebase import 파일 수 850개 (기준선: 902개)`
- **direct-fetch-ratchet**:
  `[Direct-Fetch Ratchet] PASS: 직접 fetch/axios 호출 파일 수 116개 (기준선: 129개)`
