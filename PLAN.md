---
intent: P-4b1 — 고객 조회 포털 로그인 API. 거래처 담당자가 이메일·비밀번호로 로그인하면 서버가 우리 쪽 해시로 검증하고 1회용 커스텀 토큰을 준다. 공격 출처를 먼저 늦추고(IP·대역 예산), 계정 잠금은 분산 공격일 때만 짧게, 로그인했던 기기는 기기 쿠키로 기억해 잠금을 건너뛴다. 잠금 판정·실패 기록·토큰 허용을 해시 계산 뒤 한 트랜잭션에서 확정. 로그아웃·비밀번호 변경은 P-4b2. 설계 원문 A:/안티그래비티/코빌원/_next/design/고객조회포털/기능명세.md — F10(전부 — 1~8 처리, 출력, 예외 문구, 4대 카드), §2-6(해시 형식·점진 재해시)·§2-7(sv)·§3-1 devices·lock 필드(151~165행), §9-B 13~19·16a(목 버전), §11-1 P-4b-1.
risk: high
owns:
  - src/app/api/portal/auth/login/route.ts
  - src/app/api/portal/auth/login/route.test.ts
  - src/services/portal/portalLogin.ts
  - src/services/portal/portalLogin.test.ts
  - src/services/portal/portalLoginTx.ts
  - src/services/portal/portalLoginTx.test.ts
  - REPORT_P-4b1.md
owns_source: 클로드 확인(10-10, main 568be1e8) — import 만(수정 금지): src/lib/portal/password.ts `verifyPortalPassword`·`fakeVerifyPortalPassword`·`hashPortalPassword`·`validatePortalPassword`, src/lib/portal/loginBudget.ts `checkLoginBudget`·`recordLoginFailure`·`recordLoginSuccess`(P-3c — 출처 예산·계정 잠금 상태 전이), src/lib/portal/deviceTrust.ts `findValidDevice`·`rotateOrRegisterDevice`·`recordDeviceFailure`·`pruneDevices`, src/lib/portal/portalEmail.ts `normalizePortalEmail`, src/lib/portal/portalAccessLog.ts `writePortalAccessLog`(P-7b), src/lib/rateLimit.ts `checkRateLimit(key, limit, windowSec)`(IP 비용 상한용 — 기존 함수), src/lib/dispatch/driverClientIp.ts `driverClientIp(headers)`(플랫폼 헤더 IP — 포털도 같은 규칙으로 씀). 문서: PortalUsers/{uid}(email·status·session_version·company_code·client_id·lock), PortalUsers/{uid}/Private/credential(cred_version·salt·params·hash), PortalUsers/{uid}/Private/devices({items:[…]}). Admin Auth `getAuth(getAdminApp())` 의 `getUser`·`updateUser`·`createCustomToken`. 엄격 tx 목 src/lib/billing/testing/strictTx.ts.
verify: node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/app/api/portal/auth src/services/portal && npx vitest run src/app/api/portal src/services/portal src/lib/portal && node scripts/harness/portal-auth-points.mjs && node scripts/harness/line-guard.mjs
attempt: 1
open:
  - none
---

# P-4b1 — 포털 로그인

포그라운드로만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. 테스트 환경 감지 분기 금지. 기존 파일 수정 금지(새 파일만). 파일당 200줄 이하. `typeof x === 'function'`·`x.method ? … :` 존재 확인 분기·가짜 결과·문자열 쪼개기 금지. 비밀번호·해시·토큰·쿠키 값을 로그·오류 메시지·REPORT 에 쓰지 마라. 설계 F10 을 **먼저 읽고 순서·숫자·코드값 그대로**.

## 필수 조건(§11-1 P-4b-1 — 문장 그대로)
로그인 허용(F10-8) 뒤 토큰 발급 전에 Admin `getUser(uid)` 의 정규화 이메일이 `PortalUsers.email` 과 다르면 `updateUser(uid,{email: PortalUsers.email})` 1회 + 기록 `DENIED{reason:'EMAIL_CHANGED'}` 후 토큰을 발급해야 한다. 이 호출은 트랜잭션 콜백 밖이어야 한다.

## 할 일
1. **portalLoginTx.ts**(트랜잭션 판정 — F10-7): `decideLoginInTx(tx, db, uid, {credVersionSeen, hashOk, deviceHash?, sourceKeys:{ip, net}, nowMs})` — PortalUsers·credential·devices 다시 읽기(읽기 전부 먼저) → cred_version 바뀜 401(카운트 0) → ① 출처 예산(`checkLoginBudget`) ② 계정 잠금(처음 보는 기기만) → 해시 틀림이면 `recordLoginFailure`(출처 예산 소진·계정 기여 상한·nd 잠금·아는 기기 fail_count·5회면 신뢰 해제) 쓰기 + 결과 LOGIN_FAIL/LOCKED / 해시 맞음이면 DISABLED 403(카운트 리셋 없음), 정상 `recordLoginSuccess` + ACTIVE 일 때만 `rotateOrRegisterDevice`(매 로그인 회전·expires_at 유지·새 기기면 flags NEW_DEVICE) → `{allowed, status, session_version, newDeviceCookie?, maxAgeSec?, log}` 반환. 쓰기는 읽기가 모두 끝난 뒤.
2. **portalLogin.ts**(F10-1~8 흐름): 형식 검사(키 email·password 만, 정규화, 비밀번호 NFKC 1~128 코드포인트 — 아니면 400·해시 0) → IP 비용 상한(IP 30회/15분·대역 100회/15분, `checkRateLimit`, 초과 429 RATE_LIMITED{retry_after}) → `PortalUsers where email == 정규화 limit 1`(트랜잭션 밖) — 없으면 `fakeVerifyPortalPassword()` 1회 후 401 INVALID_CREDENTIALS → 기기 판정(쿠키 portal_dc 의 sha256 이 devices 에 있고 서버 유효) → 빠른 거절(해시 없이 429/423) → scrypt(트랜잭션 밖) → `db.runTransaction(decideLoginInTx)` → 허용이면 회사·거래처 활성(F12-5·6 와 같은 코드) → **P-4b-1 이메일 되돌림(트랜잭션 밖)** → `createCustomToken(uid, {portal: true, sv: session_version})` → 기록(LOGIN·LOGIN_FAIL·LOCKED·DENIED — 있는 계정일 때만, `writePortalAccessLog`).
3. **login/route.ts**: POST, 본문 16KB 초과 413, zod strict. 성공 `{custom_token, status}` + ACTIVE 면 `Set-Cookie: portal_dc=…; HttpOnly; Secure; SameSite=Strict; Path=/api/portal/auth; Max-Age=…`. 예외 문구는 F10-3 그대로(401 계정 존재 여부 밝히지 않음). IP 는 `driverClientIp(req.headers)`(없으면 IP 키는 건너뛰고 대역 키도 없음 — 설계 SEC-1b 와 같은 원칙).
4. **시험**(엄격 tx 목)
   - portalLoginTx.test.ts: §9-B 13~19·16a 목 버전 — 5번째 실패와 정답이 동시에(실패 먼저 커밋 → 정답 423, 정답 먼저 → 성공), IP 하나로 계정 잠금 불가(15분 5회 넘어도 계정 nd_fails 기여 5 이하), 대역 2곳 분산 20회 → nd 잠금 1분·두 번째 2분·최대 30분, 아는 기기는 nd 잠금 무시·그 기기 5회 실패 시 신뢰 해제, cred_version 바뀜 → 401·카운트 0, DISABLED 해시 맞음 → 403·카운트 그대로, PENDING_EMAIL → 허용·기기 등록 0, 성공 시 회전(새 쿠키 값·expires_at 그대로).
   - portalLogin.test.ts: 없는 이메일 → 가짜 해시 1회·401·쓰기 0·기록 0 / 형식 오류 → 해시 0 / 비밀번호 129 코드포인트 400 / 빠른 거절 시 scrypt 0회 / P-4b-1: Auth 이메일 다름 → updateUser 1회(트랜잭션 콜백 밖에서 호출됐는지 호출 순서로 단언)·DENIED 기록·토큰 발급 / 회사 DELETED → 403·토큰 0 / 커스텀 토큰 claims 가 `{portal:true, sv}` 정확히.
   - route.test.ts: Set-Cookie 속성 정확히(Path=/api/portal/auth·HttpOnly·Secure·SameSite=Strict·Max-Age), PENDING_EMAIL 은 쿠키 없음, 모르는 키 400, 413.
   - **에뮬레이터 동시성 시험(§9-B 13)은 작성하지 말고 REPORT 에 "클로드가 에뮬레이터로 실행" 1줄** — 클로드 몫.
5. verify → 커밋 `git -c core.hooksPath=/dev/null commit -m "feat(portal): P-4b1 포털 로그인(IP 비용 상한·출처 예산 먼저·분산 공격일 때만 짧은 계정 잠금·기기 쿠키 회전·판정은 해시 뒤 한 트랜잭션·Auth 이메일 되돌림) + 경합·잠금 시험"`. REPORT_P-4b1.md 에 항목별 결과·verify 끝 10줄.

## 금지
owns 밖 수정(src/lib/portal/** 포함), 비밀 값 출력, 로그아웃·비밀번호 변경(P-4b2), 화면, push, 금고 접근.
