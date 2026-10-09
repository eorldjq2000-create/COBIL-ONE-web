# REPORT — P-4b2 고객 조회 포털 로그아웃·비밀번호 변경

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/portal/auth/logout/route.ts` (신규, 49줄)
- `src/app/api/portal/auth/logout/route.test.ts` (신규, 149줄)
- `src/app/api/portal/auth/password/route.ts` (신규, 78줄)
- `src/app/api/portal/auth/password/route.test.ts` (신규, 140줄)
- `src/services/portal/portalPasswordChange.ts` (신규, 146줄)
- `src/services/portal/portalPasswordChange.test.ts` (신규, 150줄)
- `REPORT_P-4b2.md` (신규)

모든 파일이 owns 범위 안이며, 파일당 200줄 이하 규칙을 준수했습니다.

---

## 2. 항목별 구현 및 시험 결과

1. **포털 로그아웃 API (`POST /api/portal/auth/logout`)**:
   - `requirePortalSession(req, { allowPendingEmail: true })` 호출로 PENDING_EMAIL 계정도 로그아웃 허용.
   - 인증 성공 시 요청 쿠키 `portal_dc`의 sha256 해시를 `PortalUsers/{uid}/Private/devices`에서 트랜잭션으로 안전하게 삭제 (해당 기기 없으면 쓰기 0).
   - 로그아웃 감사 로그(`LOGOUT`) 1건 기록.
   - 토큰 만료 또는 인증 실패 시에도 항상 `Set-Cookie: portal_dc=; Max-Age=0; Path=/api/portal/auth; HttpOnly; Secure; SameSite=Strict`와 200 `{ok:true}`를 반환하여 클라이언트 세션이 안전하게 종료되도록 보장.

2. **비밀번호 변경 서비스 (`portalPasswordChange.ts`)**:
   - 새 비밀번호 규칙(F13, 10자 이상, 제어문자/반복문자 금지, 이메일 일치 불가) 및 동일 비밀번호 방어(400 `SAME_PASSWORD`).
   - 느린 scrypt 검증/해싱 연산은 Firestore 트랜잭션 밖에서 선행 처리.
   - Firestore 트랜잭션 내 `reads before writes` 엄격 준수:
     - `cred_version` 변경 시 즉시 401 `CREDENTIAL_CHANGED`.
     - 기기 기준 잠금 상태 검증 (계정 잠금 423 `LOCKED`, 소스 스로틀링 429).
     - 현재 비밀번호 불일치 시 기기 실패 카운트 증가(+5회 도달 시 신뢰 해제) 및 401 반환.
     - 비밀번호 변경 성공 시: 새 해시 저장, `cred_version+1`, `session_version+1`, 기존 신뢰 기기 일괄 폐기 후 **이 기기만** 새 `portal_dc`로 재등록.
   - 트랜잭션 완료 후:
     - 트랜잭션 콜백 밖에서 `revokeRefreshTokens(uid)` 1회 호출 (타 기기 토큰 즉시 무효화).
     - 새 세션 버전(`sv: newSessionVersion`)이 포함된 커스텀 토큰 발급.
     - `PASSWORD_CHANGE` 접근 로그 기록.

3. **비밀번호 변경 라우트 (`POST /api/portal/auth/password`)**:
   - `requirePortalUser` 적용: ACTIVE 계정만 허용, PENDING_EMAIL은 403 `EMAIL_UNVERIFIED` 차단.
   - 본문 크기 16KB 초과 방어 (413 `PAYLOAD_TOO_LARGE`).
   - zod strict 유효성 검사 적용.
   - 성공 시 `{ custom_token }` 응답 및 새 기기 만료 시간에 맞춘 `portal_dc` 쿠키 발급.

---

## 3. verify 실행 결과 (exit code: 0)

실행 명령:
`node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/portal/auth src/services/portal && npx vitest run src/app/api/portal src/services/portal src/lib/portal && node scripts/harness/portal-auth-points.mjs && node scripts/harness/line-guard.mjs`

verify 끝 10줄 출력:
```text
Test Files  27 passed (27)
Tests       178 passed (178)
Start at    01:27:04
Duration    3.88s (transform 3.25s, setup 0ms, import 12.19s, tests 4.00s, environment 4ms)

[Portal Auth Points Gate] PASS (모든 검사 통과)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
