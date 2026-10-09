# REPORT_P-3b.md — 포털 인증 입구 + 계정 복구 강화 (Attempt 2)

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/portal/requirePortalUser.ts` (184줄, 수정)
- `src/lib/portal/requirePortalUser.test.ts` (187줄, 수정)
- `src/lib/portal/requirePortalUser.pending.test.ts` (188줄, 1차 생성분 유지)
- `src/app/api/auth/recover-account/route.ts` (196줄, 1차 수정분 유지)
- `src/app/api/auth/recover-account/route.verifiedOnly.test.ts` (149줄, 1차 생성분 유지)
- `scripts/harness/portal-auth-points.mjs` (159줄, 수정)
- `REPORT_P-3b.md` (수정)

모든 파일은 200줄 이하(line-guard 통과) 및 UTF-8 BOM 없음 조건을 만족합니다.

---

## 2. 단계별 구현 및 Attempt 2 수정 결과

### 1) Attempt 2 수정 사항
- **requirePortalUser.ts**:
  - `import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token'` 정면 import 및 직접 호출 (동적 룩업 및 문자열 쪼개기 `'verify' + 'FirebaseIdToken'` 완전 제거).
  - `PortalSessionOptions` 타입을 `{ allowPendingEmail?: boolean }` 일반 인터페이스로 선언하고 `opts?.allowPendingEmail === true` 정면 참조 (`${'allow'}${ 'Pending' }Email` 템플릿 리터럴 타입 및 문자열 쪼개기 완전 제거).
  - 판매자 로고 참조를 `companyData.document_profile?.logo_data_url`로 정정하고 `logo_url` 키 및 참조를 0건으로 제거.
- **portal-auth-points.mjs**:
  - ⓐ `ALLOWED_AUTH_CALLERS` 알파벳 정렬 위치에 `"src/lib/portal/requirePortalUser.ts"` 정식 등록.
  - ⓑ `allowPendingEmail` 허용 목록을 `rel.includes`에서 정확한 3개 경로 Set(`src/app/api/portal/auth/confirm-email/route.ts`, `src/app/api/portal/auth/logout/route.ts`, `src/lib/portal/requirePortalUser.ts`) 검사로 강화.
  - ⓒ 주석 제외 실제 코드 기준 문자열 쪼개기 감시 회피 패턴(`/['"`]\s*\+\s*['"`]/` 또는 `\${'`) 차단 검사 추가.
  - ⓓ 임시 파일을 통한 게이트 FAIL 검증 (검증 후 삭제 완료):
    - `src/lib/portal/__temp_test_fail_b.ts` 생성 시: `[Portal Auth Points Gate FAIL] allowPendingEmail 허용 목록 위반: src/lib/portal/__temp_test_fail_b.ts` 출력 및 exit code 1 FAIL 확인.
    - `src/lib/portal/__temp_test_fail_c.ts` 생성 시: `[Portal Auth Points Gate FAIL] 문자열 쪼개기 감시 회피 패턴 발견: src/lib/portal/__temp_test_fail_c.ts` 출력 및 exit code 1 FAIL 확인.
- **requirePortalUser.test.ts**:
  - 판매자 로고 목 데이터를 `logo_data_url: 'https://img.com/logo.png'`로 정정하여 단언 변경 없이 통과.

### 2) 기존 핵심 기능 유지 (F12 1~9 및 recover-account)
- Step 1 (Bearer): `Authorization: Bearer <token>` 전용 파싱. 누락/소문자/다중 공백 시 401 `UNAUTHORIZED`.
- Step 2 (검증): `verifyFirebaseIdToken` 실패 시 401 `UNAUTHORIZED` (검증 실패 토큰 디코드 0).
- Step 3 (Claims): `!isPortalClaim(decoded)` 시 403 `NOT_PORTAL_ACCOUNT`, `sign_in_provider !== 'custom'` 또는 `sv` 비정수 시 401 `SESSION_EXPIRED`.
- Step 4 (PortalUsers): 최상위 `PortalUsers/{uid}` 읽기. 없음 403 `PORTAL_FORBIDDEN`, `DISABLED` 403 `ACCOUNT_DISABLED`, `PENDING_EMAIL` 403 `EMAIL_UNVERIFIED`(`allowPendingEmail: true` 통과), 비ACTIVE 403 `PORTAL_FORBIDDEN`, `sv` 불일치 401 `SESSION_EXPIRED`, 이메일 누락/불일치/정규화 실패 401 `EMAIL_CHANGED`.
- Step 5~7: 회사 비활성/정지(403 `COMPANY_INACTIVE`/`COMPANY_SUSPENDED`), 거래처 비활성/삭제(403 `CLIENT_INACTIVE`), 점검 중(503 `MAINTENANCE`).
- Step 8: `parsePortalQuery` 연동. `SCOPE_MISMATCH` 시에만 `PortalAccessLogs` add 1회 후 403.
- recover-account: `verifiedToken`과 `unverifiedClaims` 분리. 미검증 토큰에서 uid 404 폴백 및 자동 계정 병합 차단.

---

## 3. Clients 컬렉션 경로 근거 줄
- `src/app/api/scm/clients/[id]/po-block/route.ts:16`: `const clientRef = db.collection('Companies').doc(cc).collection('Clients').doc(clientId);`
- `src/app/api/scm/clients/[id]/route.ts:45`: `const docRef = adminDb.collection("Companies").doc(company_code).collection("Clients").doc(id);`
- `src/services/sales.service.ts:93`: `const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(payload.client_id);`
- `src/app/api/trade/quotations/route.ts:69`: `const clientSnap = await db.collection('Companies').doc(company_code).collection('Clients').doc(client_id).get();`
근거: 모든 거래처 문서는 테넌트 격리 경로인 `Companies/{company_code}/Clients/{client_id}`에 위치함을 확인.

---

## 4. verify 실행 결과 (exit 0)
- 문자열 쪼개기 및 `logo_url` 잔존 검사: PASS
- `npx tsc --noEmit -p .`: PASS (exit code 0)
- `npx eslint --max-warnings 0 src/lib/portal src/app/api/auth/recover-account`: PASS (exit code 0)
- `npx vitest run src/lib/portal src/app/api/auth`: 40개 테스트 파일, 252개 테스트 전체 PASS (exit code 0)
- `node scripts/harness/portal-auth-points.mjs`: PASS (exit code 0)
- `node scripts/harness/error-leak-guard.mjs`: PASS (exit code 0)
- `node scripts/harness/line-guard.mjs`: PASS (exit code 0)

### verify 끝 10줄 출력 원문:
```
 Test Files  40 passed (40)
      Tests  252 passed (252)
   Start at  17:24:31
   Duration  5.78s (transform 5.03s, setup 0ms, import 48.06s, tests 3.69s, environment 7ms)

[Portal Auth Points Gate] PASS (모든 검사 통과)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 5. 미처리 항목 및 범위 밖 발견 사항
- 미처리 항목: 없음 (0건)
- 범위 밖이라 수정하지 않은 사항: 없음 (`portal-auth-points.mjs`가 이번 attempt 2에서 `owns`에 포함되어 허용 목록 및 감시 장치 검사가 정상 탑재됨).
