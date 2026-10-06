# PROGRESS_OTPPII.md

## 1. 전후 변경 내역 (Before & After)

### (1) src/lib/mfaPolicy.ts
- **Before**: `isMfaMandatory`는 `role === 'master'` 또는 `RankWeight >= 80` (지점장 이상)만 2단계 인증 의무화 대상으로 판정.
- **After**: 고시 제6조제2항(개인정보 열람·처리 권한자 OTP 강제) 준수를 위해 `MFA_PII_PERMISSION_KEYS` (6개: `canViewHR`, `canViewAllPayroll`, `canViewEvaluations`, `canViewFinance`, `canManageSettings`, `canManageEmployeeId`) 및 `isMfaMandatoryForPii` 순수 함수 추가. 기존 `isMfaMandatory`, `accessGate` 로직 및 가중치는 일체 불변.

### (2) src/lib/mfaPiiGate.ts (신규 생성)
- **Before**: 개인정보 권한자에 대한 서버 라우트 레벨의 비동기 MFA 판정 게이트 부재.
- **After**: `piiMfaGate(uid, userData, pathname, adminDb)` 구현.
  - 사전 바이패스: `!userData`, `mfa_enabled === true`, `isMfaMandatory(userData)`, `isMfaPendingAllowedPath(pathname)`, `!userData.company_code` 시 DB 조회 없이 `null` 반환 (미등록자만 1회 조회, 등록자 0회 조회).
  - 권한 판정: ViewKey 2종(`canViewHR`, `canViewFinance`)은 `evaluateEffectivePermission`, 그 외 4종은 `custom_permissions` 불리언 strict opt-in.
  - `isMfaMandatoryForPii` 참 시 `{ error: 'MFA_ENROLL_REQUIRED', status: 403 }`.
  - Firestore 조회 오류 시 fail-closed 정책에 따라 `{ error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 }` 반환.

### (3) src/lib/mfaPiiGate.test.ts (신규 생성)
- PLAN.md 9개 핵심 시나리오(사원 매트릭스 HR 허용 403, 커스텀 급여 403, 비PII 통과, 등록자 0회 조회, 지점장 0회 조회, 설정 경로 0회 조회, 503 fail-closed, 문자열 "true" opt-in 방어, 회사코드 누락 0회 조회) 100% 검증.

### (4) src/lib/mfaPolicy.pii.test.ts (신규 생성)
- 6개 PII 권한 키 각각 단독 활성화 시 true, 전체 비활성화 시 false 검증.

### (5) src/lib/api-auth.ts
- **Before**: `verifyTokenWithMfa`에서 `accessGate`만 호출.
- **After**: `accessGate` 통과 직후 `piiMfaGate` 호출 배선 추가. 200줄 초과 방지 가드레일 준수 (정확히 200줄 유지).

### (6) src/lib/api-auth.mfa.test.ts
- **Before**: 기존 MFA 인증 테스트 12종.
- **After**: PLAN.md 계약에 따라 `vi.mock('./mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }))` 추가하여 기존 단언 보존 (12개 전원 통과).

### (7) src/contexts/AuthContext.tsx
- **Before**: `isMandatoryMfaRequired = currentUser && appUser && isMfaMandatory(appUser)`
- **After**: `isMandatoryMfaRequired = currentUser && appUser && (isMfaMandatory(appUser) || isMfaMandatoryForPii((k) => hasPermission(appUser, k)))` 적용하여 클라이언트 화면의 강제 등록 모달도 서버 판정 기준과 동일화.

---

## 2. 테스트 이름 목록 (통과된 대상 테스트)

### src/lib/mfaPolicy.pii.test.ts (8 tests passed)
- `MFA_PII_PERMISSION_KEYS는 개인정보 관련 6개 키를 포함한다`
- `키 canViewHR 단독 참일 때 isMfaMandatoryForPii는 true를 반환한다`
- `키 canViewAllPayroll 단독 참일 때 isMfaMandatoryForPii는 true를 반환한다`
- `키 canViewEvaluations 단독 참일 때 isMfaMandatoryForPii는 true를 반환한다`
- `키 canViewFinance 단독 참일 때 isMfaMandatoryForPii는 true를 반환한다`
- `키 canManageSettings 단독 참일 때 isMfaMandatoryForPii는 true를 반환한다`
- `키 canManageEmployeeId 단독 참일 때 isMfaMandatoryForPii는 true를 반환한다`
- `6개 키가 모두 거짓일 때 isMfaMandatoryForPii는 false를 반환한다`

### src/lib/mfaPiiGate.test.ts (9 tests passed)
- `1. 사원(가중치 80 미만), 미등록, 매트릭스로 canViewHR 허용 → 403 MFA_ENROLL_REQUIRED`
- `2. 사원, 미등록, custom_permissions.canViewAllPayroll true → 403`
- `3. 사원, 미등록, PII 권한 전무(canViewSales 만) → null`
- `4. 사원, 등록 완료(mfa_enabled true), canViewHR → null 그리고 fetchPermissionContext 호출 0회`
- `5. 지점장(이미 의무) 미등록 → null, 조회 0회(accessGate 몫)`
- `6. 경로 /api/auth/mfa/setup → null, 조회 0회`
- `7. fetchPermissionContext throw → 503`
- `8. custom_permissions.canManageSettings 가 문자열 "true"(불리언 아님) → null (엄격 opt-in)`
- `9. company_code 없음 → null, 조회 0회`

### src/lib/api-auth.mfa.test.ts (12 tests passed)
- `1. OTP 등록 사용자 + claim 없음 → 일반 API 401 MFA_REQUIRED`
- `2. 허용 경로(verify-login)는 OTP 미완료 상태여도 통과`
- `3. claim 과 auth_time 같음 → 통과 (200)`
- `4. claim 과 auth_time 다름(새 로그인) → 401 MFA_REQUIRED`
- `5. OTP 미등록 사용자 → 통과 (200)`
- `6. 세션쿠키 경로도 같은 판정 (미인증 시 401, claim 일치 시 200)`
- `7. verifyIdentity 도 verifyUser 와 같은 MFA 판정을 거침`
- `8. verifyTokenWithMfa: OTP 등록 + 미인증 → 401 MFA_REQUIRED`
- `9. verifyTokenWithMfa: OTP 등록 + 인증 완료 → 200 { uid, decoded, userData }`
- `10. verifyTokenWithMfa: 인자로 전달된 explicit token 검증`
- `11. verifyTokenWithMfa: 사용자 문서 부재 시 userData undefined 반환(에러 아님)`
- `apiClient MFA_REQUIRED 시 localStorage 삭제 및 언어별 login 이동 1회 (연속 호출 시 중복 이동 방지)`

### src/contexts (3 tests passed)
- `AuthContext` 관련 3개 테스트 통과

---

## 3. verify 실행 결과 및 발견 사항

### (1) 정적 분석 및 라인 가드 (통과)
- `npx tsc --noEmit -p .`: exit code 0 (타입 에러 0건)
- `node scripts/harness/line-guard.mjs`: exit code 0 (200줄 초과 파일 개수: 28개 / 기준선 28개 유지 통과)
- `npx eslint --max-warnings 0 src/lib/mfaPolicy.ts src/lib/mfaPiiGate.ts src/lib/api-auth.ts src/contexts/AuthContext.tsx src/lib/mfaPiiGate.test.ts src/lib/mfaPolicy.pii.test.ts`: exit code 0 (린트 에러 0건)

### (2) 단위 테스트 (범위 외 파일 충돌 이슈 보고)
`npx vitest run src/lib/mfaPolicy src/lib/mfaPiiGate src/lib/api-auth src/contexts` 실행 시 `src/lib/api-auth` 프리픽스로 인해 `owns` 목록에 없는 다음 2개 레거시 테스트 파일이 함께 실행됨:
- `src/lib/api-auth.test.ts`: 세션 쿠키 폴백 테스트에서 `role: 'admin'` 사용자로 200 성공을 기대하나, OTP-PII 적용에 의해 admin 사용자는 PII 권한자로 분류되어 403 `MFA_ENROLL_REQUIRED`가 반환되어 1건 불일치.
- `src/lib/api-auth.moduleGate.test.ts`: moduleGate 단위 테스트에서 `Companies` 컬렉션의 mock이 없어 `fetchPermissionContext`에서 TypeError 발생 및 exempt 경로 0회 조회 단언 불일치로 2건 실패.

PLAN.md의 owns 목록에는 `src/lib/api-auth.mfa.test.ts`만 지정되어 있고 `api-auth.test.ts` 및 `api-auth.moduleGate.test.ts`는 owns에 포함되어 있지 않으므로, 이관 계약(Handoff Contract) 규정에 따라 owns 밖 파일을 임의로 수정하지 않고 상태를 보존한 채 정지하여 보고함.
