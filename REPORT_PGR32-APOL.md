# REPORT — PGR32-APOL: 결재 정책 설정 v2 연결 및 스키마 검증

## 1. 개요
- **목적**: 결재 정책 설정을 v2 회사 설정(`approval_policy`)으로 실제 연결하고, 서버 허용 키 및 값 형식 검증(Zod)을 추가하여 통합 브랜치 단위 시험 실패(`src/app/api/approval/policy/route.test.ts`)를 해소하며, 화면 훅을 Firestore에서 v2 엔드포인트로 마이그레이션.
- **수행 원칙**: Only owns, BOM 없음, 200줄 래칫 준수, 기능 무력화/단언 완화 0건, 순수 포그라운드 검증.

---

## 2. 수정한 파일 목록 (owns 대조)

| 파일 경로 | 작업 내용 | 라인 수 (200줄 이하) |
|---|---|---|
| `src/server/operations/w4/types.ts` | `ALLOWED_SETTING_KEYS`에 `'approval_policy'` 추가 | 78줄 |
| `src/server/operations/w4/schemas.ts` | `UpdateSettingSchema`에 `superRefine` 추가하여 `approval_policy` 값 검증 | 77줄 |
| `src/server/operations/w4/approvalPolicySchema.ts` | `ApprovalPolicyValueSchema` 신규 정의 (strict, 4종 모드 enum, 금액 범위, 폼 오버라이드 100개 상한) | 24줄 |
| `src/server/operations/w4/approvalPolicySchema.test.ts` | 신규 스키마 단위 시험 (a~h 항목 검증) | 106줄 |
| `src/hooks/useApprovalPolicy.ts` | Firestore / 레거시 API 의존성 제거, v2Fetch/v2Mutate 연동, 반환 시그니처 유지 | 103줄 |
| `src/hooks/__tests__/useApprovalPolicy.v2.test.ts` | v2 훅 단위 시험 (GET/POST 정상 동작, firestore 호출 0회 검증) | 155줄 |
| `src/components/approval/policy/ApprovalPolicyManage.tsx` | 결과를 버리던 redundant `loadV2Settings` 제거 및 저장 연동 확인 | 177줄 |
| `src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx` | v2 정책 저장 및 폴백 UI 동작 테스트 (단언 수 유지 및 보강) | 130줄 |
| `src/app/api/approval/policy/route.test.ts` | 기존 실패 시험(`accepts the company approval policy...`) 통과 확인 | 194줄 (기존) |
| `REPORT_PGR32-APOL.md` | 작업 완료 보고서 | 본 파일 |

---

## 3. 핵심 변경 상세

1. **서버 허용 키 및 값 엄격 검증 (`types.ts`, `schemas.ts`, `approvalPolicySchema.ts`)**
   - `ALLOWED_SETTING_KEYS`에 `'approval_policy'` 추가.
   - `ApprovalPolicyValueSchema`:
     - `signPolicyMode`: `'FLEXIBLE' | 'STAMP_ONLY' | 'SIGNATURE_REQUIRED' | 'AMOUNT_THRESHOLD'`
     - `thresholdAmount`: `0` ~ `10,000,000,000,000` (정수)
     - `allowDrafterAutoStamp`: boolean
     - `requireCommentOnReject`: boolean
     - `form_policies`: record (최대 100개 키)
     - `.strict()`: 서버 제어 필드(`updated_at`, `updated_by`) 및 미등록 필드(`foo` 등) 유입 차단.
   - `UpdateSettingSchema`: `setting_key === 'approval_policy'`일 때 `ApprovalPolicyValueSchema`를 `superRefine`으로 검사하고, 다른 설정 키는 기존 동작을 완벽히 유지.

2. **화면 훅 v2 마이그레이션 (`useApprovalPolicy.ts`, `ApprovalPolicyManage.tsx`)**
   - Firestore 실시간 구독(`onSnapshot`) 및 옛 `/api/approval/policy` 호출을 완전히 제거.
   - `v2Fetch` 및 `v2Mutate`를 통해 `/api/v2/operations/settings`로 조회 및 저장.
   - 소속 회사 식별자는 `activeCompanyId || me.company_id || appUser.company_code` 순으로 안전하게 추출.
   - 기존 반환 인터페이스 `{ policy, loading, saving, updatePolicy }`를 100% 동일하게 유지하여 의존 컴포넌트(`ApprovalClientWrapper` 등) 무수정 호환 보장.
   - `ApprovalPolicyManage.tsx`에서 결과를 버리던 무의미한 `loadV2Settings` `useEffect` 제거.

---

## 4. 최종 검증 결과 (Verify Execution Evidence)

### 4.1 TypeScript 검사
```
Command: npx tsc --noEmit
Exit Code: 0
Output: (0 errors)
```

### 4.2 관련 단위 시험
```
Command: npx vitest run src/server/operations/w4/approvalPolicySchema.test.ts src/hooks/__tests__/useApprovalPolicy.v2.test.ts src/app/api/approval/policy/route.test.ts
Exit Code: 0
Output:
 RUN  v4.1.12 A:/lanes/pgr32-apol

 Test Files  3 passed (3)
      Tests  21 passed (21)
   Start at  12:11:41
   Duration  1.53s (transform 140ms, setup 0ms, import 1.22s, tests 267ms, environment 816ms)
```

### 4.3 UI 단위 시험
```
Command: npx vitest run -c vitest.ui.config.mts src/components/approval/__tests__/w4ApprovalPolicy.ui.test.tsx
Exit Code: 0
Output:
 RUN  v4.1.12 A:/lanes/pgr32-apol

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  12:11:50
   Duration  1.40s (transform 150ms, setup 0ms, import 392ms, tests 130ms, environment 702ms)
```

### 4.4 정합성 가드 검사
```
Command: node scripts/harness/modal-portal-guard.mjs; node scripts/harness/view-inline-guard.mjs
Exit Code: 0
Output:
[Modal Portal] PASS: 1379 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
```

---

## 5. 미처리 및 범위 밖 항목
- 처리하지 못한 항목: 없음 (0건)
- 작업 중 발견했으나 고치지 않은 항목: 없음 (모든 변경이 `owns` 범위 내에서 완료됨)
- 커밋 및 push: PLAN.md 및 사용자 지침에 따라 실행하지 않음 (커밋 대기 상태 보존).
