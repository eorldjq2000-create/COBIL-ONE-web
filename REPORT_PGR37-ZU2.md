# PGR37-ZU2 이행 보고서 (Z-U2: 백업·재해복구 및 컴플라이언스 화면 연결)

## 1. 개요 및 계약 요약
- **Intent**: 수동 DB 백업 트리거 및 컴플라이언스 종합 리포트를 `/api/v2/operations/backups` 및 `/api/v2/operations/compliance`로 100% 전환
- **Bundle**: PGR37-ZU2 (W4 화면 연결 묶음 2: Z-U2)
- **Owns 범위 준수**:
  - `src/app/[lang]/settings/backups/components/BackupsContent.tsx` (수정)
  - `src/app/[lang]/settings/compliance/components/ComplianceContent.tsx` (수정)
  - `src/app/api/v2/operations/compliance/route.ts` (수정)
  - `src/app/[lang]/settings/__tests__/backups_compliance.ui.test.tsx` (신규 작성)
  - `REPORT_PGR37-ZU2.md` (보고서 작성)

---

## 2. 1단계: 실패하는 시험 후보 작성 및 실패 확인 (RED)

### 2.1 신규 UI 시험 파일 작성
- 경로: `src/app/[lang]/settings/__tests__/backups_compliance.ui.test.tsx` (168줄, 200줄 래칫 규칙 준수)
- 계약 명세 시험명:
  `should trigger backup via /api/v2/operations/backups with idempotency key and render compliance report`
- 계약 단언:
  - `expect(backupReqHeaders['Idempotency-Key']).toBe(testIdempotencyKey)`
  - `expect(backupRes.status).toBe(201)` (POST `/api/v2/operations/backups`)
  - `expect(complianceRes.body.report.active_holds_count).toBeDefined()`

### 2.2 실패 확인 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu2

 ❯ src/app/[lang]/settings/__tests__/backups_compliance.ui.test.tsx (1 test | 1 failed) 1089ms
     × should trigger backup via /api/v2/operations/backups with idempotency key and render compliance report 1088ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/settings/__tests__/backups_compliance.ui.test.tsx > W4 Z-U2: Backups & Compliance v2 UI Tests > should trigger backup via /api/v2/operations/backups with idempotency key and render compliance report
AssertionError: expected +0 to be 201 // Object.is equality

- Expected
+ Received

- 201
+ 0

 ❯ src/app/[lang]/settings/__tests__/backups_compliance.ui.test.tsx:130:32
    128|
    129|     await waitFor(() => {
    130|       expect(backupRes.status).toBe(201);
       |                                ^
    131|     });
    132|     expect(backupReqHeaders['Idempotency-Key']).toBe(testIdempotencyKey);

 Test Files  1 failed (1)
      Tests  1 failed (1)
```
- **실패 원인**: 기존 `BackupsContent.tsx`가 레거시 v1 엔드포인트 `/api/settings/backups`를 호출하며 `Idempotency-Key` 헤더를 전송하지 않았고, `ComplianceContent.tsx`가 v2 컴플라이언스 엔드포인트를 호출하지 않아 발생.

---

## 3. 2단계: 코드 수정 및 v2 전환 구현 (GREEN)

### 3.1 `src/app/[lang]/settings/backups/components/BackupsContent.tsx` (178줄)
- **v2 전환**: 옛 API `/api/settings/backups` 및 `localStorage` Firebase 토큰 읽기를 완전히 제거하고, `v2Fetch` 기반 `/api/v2/operations/backups` 조회 및 생성으로 전환.
- **테넌트 격리**: `companyId: appUser?.company_code`를 `v2Fetch`에 전달하여 요청 헤더 `x-company-id` 보장.
- **멱등키 안전 보장 (`Idempotency-Key`)**:
  - `const idempotencyKeyRef = useRef(crypto.randomUUID())` 도입.
  - 요청 실패 및 네트워크 지연 재시도 시 **동일한 멱등키를 유지**하여 중복 백업 실행 원천 차단.
  - 백업 성공 시에만 차기 작업을 위해 신규 UUID를 발급.
- **MFA 검증 연동**: `requireMfa: true` 대응 및 403 발생 시 토스트/이벤트 처리.
- **의존성 좁히기**: `useEffect`/`useCallback`에 전체 `appUser` 대신 `companyCode` 원시값으로 좁혀 무한 리렌더 방지.

### 3.2 `src/app/[lang]/settings/compliance/components/ComplianceContent.tsx` (197줄)
- **v2 전환**: Firestore 직접 접근(`FeatureFlagContext.tsx:56`) 및 로컬 데모 상태 의존성을 제거하고 `v2Fetch` 기반 `/api/v2/operations/compliance` 리포트 연동.
- **리포트 시각화**: `active_holds_count`, `retention_policies`, `backups` 최신 현황 카드를 실시간 표출.
- **CSV 내보내기**: UTF-8 BOM (`\uFEFF`) 내보내기 규격 유지.

### 3.3 `src/app/api/v2/operations/compliance/route.ts` (20줄)
- `getComplianceReport`의 `legal_holds.total_active`를 `active_holds_count` 필드로 함께 매핑하여 클라이언트 및 시험 단언 계약 충족.

---

## 4. 3단계: 최종 기계적 검증 결과

### 4.1 타입 검사 (`npx tsc --noEmit`)
```text
Command exited with code 0.
```

### 4.2 신규 UI 시험 (`backups_compliance.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu2

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  20:41:16
   Duration  1.63s (transform 142ms, setup 0ms, import 563ms, tests 146ms, environment 747ms)
```

### 4.3 기존 연관 단위/라우트 시험
```text
 RUN  v4.1.12 A:/lanes/pgr37-zu2

 Test Files  3 passed (3)
      Tests  15 passed (15)
   Start at  20:43:25
   Duration  1.33s (transform 140ms, setup 0ms, import 2.25s, tests 136ms, environment 0ms)
```
- `src/app/api/settings/backups/route.test.ts`
- `src/app/api/settings/compliance/route.test.ts`
- `src/lib/backup/exportCompanyData.test.ts`

### 4.4 Postgres 연관 테스트 (`vitest.pg.config.mts`)
- `tests/pg/w4_z_backup.test.ts`:
  ```text
  Test Files  1 passed (1)
        Tests  4 passed (4)
     Duration  10.58s
  ```
- `tests/pg/backup_restore_safety.test.ts`:
  ```text
  Test Files  1 passed (1)
        Tests  12 passed (12)
     Duration  3.83s
  ```
- `tests/pg/backup_restore.test.ts`:
  ```text
  Test Files  1 passed (1)
        Tests  4 passed (4)
     Duration  13.01s
  ```

### 4.5 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  ```text
  [Modal Portal] PASS: 1406 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```text
  PASS view-inline guard: 0 violations found
  ```
- `node scripts/harness/line-guard.mjs`:
  ```text
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```

---

## 5. 결론 및 준수 사항
- **Owns 파일 외 무단 수정 0건**: 오직 지정된 5개 파일(컴포넌트 2개, 라우트 1개, 시험 1개, 보고서 1개)만 외과적으로 수정 및 생성함.
- **커밋 및 푸시 미실행**: 계약 및 사용자 지침에 따라 임의 커밋 및 push를 일절 수행하지 않음.
- **기능 삭제 또는 완화 0건**: 기존 기능 및 보안 정책을 완전히 유지하며 v2로 안전하게 전환 완료.
