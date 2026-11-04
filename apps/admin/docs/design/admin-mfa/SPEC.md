# SPEC — 관리자 앱 2차인증(OTP) 전원 강제

## 0. 현황 (2026-09-25 코드 조사, 읽기 전용)

| 항목 | 사실 | 근거 |
|---|---|---|
| 로그인 | 클라이언트 `signInWithEmailAndPassword` 후 `/`로 이동. 2차 단계 없음 | `src/app/login/page.tsx:25,40` |
| 화면 보호 | 클라이언트 `AuthContext`가 Admins 문서 존재로 `role: "admin"` 판정, 아니면 로그아웃 | `src/contexts/AuthContext.tsx:185-189, 232-269` |
| 미들웨어 | 빈 가드(주석만). `/api/*` 통과 | `src/middleware.ts:14,17-21` |
| API 인증 A | `lib/auth/verifyAdmin.ts` — `firebase-admin` `verifyIdToken` + `Admins/{uid}` 존재. 실패 시 `AUTH_*` 예외 | `verifyAdmin.ts:30-68` |
| API 인증 B | `lib/api-auth.ts` `verifyAdmin` — 자체 JWT 검증 + `Users.role == 'admin'`. 실패 시 `{error,status}` 반환, catch 에서 전부 401 | `api-auth.ts:21-47` |
| A 사용 라우트 파일(12, 호출 13곳) | audit-log, companies/[code], create-company, deploy-rules, pricing, refund, system-config(GET·POST), user-role, users/[uid], payments/verify, subscriptions/cancel, subscriptions/extend | `grep "lib/auth/verifyAdmin"` |
| B 사용 라우트 파일(7, 호출 8곳) | company-config, dashboard-stats, payments(GET·POST), system, update-subscription, users, subscriptions/credit(감사로그 함수만 A 에서 import) | `grep "@/lib/api-auth"` |
| 라우트 에러 매핑 | A 사용 라우트는 `message.includes('AUTH') ? 401` 패턴 | 예: `user-role/route.ts:116` |
| 레이트리밋 | 인메모리(인스턴스별). 서버리스에서 무차별 대입 방어로는 약함 | `src/lib/rateLimit.ts:1-3` |
| Admins 규칙 | 읽기: 본인·관리자. 쓰기 규칙 없음(=클라이언트 쓰기 불가). 하위 컬렉션 규칙 없음(=전부 거부). `{document=**}` 와일드카드는 Companies·SystemLogs 에만 | `firestore.rules:253-255, 5, 231` |
| 고객앱 MFA | `Users/{uid}.mfa_enabled/mfa_secret`, 백업 해시 `Users/{uid}/Private/security`, 클레임 `mfa_auth_time == auth_time` 이면 통과 | `MY-DB/src/lib/mfaPolicy.ts:37-52`, `api/auth/mfa/*` |
| 고객앱 MFA 약점(이식 시 고칠 것) | ① `decryptMfaSecret` 가 `:` 3조각이 아니면 **평문 그대로 반환** ② `setup` 이 비밀키를 클라이언트에 주고 `verify-and-enroll` 이 **클라이언트가 보낸 비밀키**를 저장 ③ TOTP 재사용 차단 없음 ④ 실패 잠금이 인메모리 레이트리밋뿐 | `mfaSecretCrypto.ts:24-28`, `setup/route.ts:18`, `verify-and-enroll/route.ts:51,93` |
| QR 라이브러리 | 관리자앱엔 없음. 고객앱은 `qrcode.react ^4.2.0` | `MY-DB/package.json:70` |
| 하네스 | typecheck·line-guard(200줄 초과 파일 수 래칫)·audit·test·coverage·build·rules-parity·indexes-parity·kst-guard | `scripts/harness.mjs:9-19` |

## 1. 결정: 고객앱과 비밀키 공유 vs 분리 → **분리**

| 기준 | 공유(`Users/{uid}.mfa_secret`) | 분리(`Admins/{uid}/Private/mfa`) ✅ |
|---|---|---|
| 암호화 키 | 관리자 Vercel 에 MY-DB 와 **같은** `MFA_ENCRYPTION_SECRET` 필요. Vercel 이 쓰기 전용 Secret 으로 저장해 **복사 불가** → 사실상 불가능 | 새 키 `ADMIN_MFA_ENCRYPTION_SECRET` 를 관리자 프로젝트에만 |
| 고객앱 정책 간섭 | 고객앱 `unenroll`(`MY-DB/.../unenroll/route.ts:44-49`)은 대표·이사가 아니면 해제 허용 → **고객앱에서 관리자 2차인증이 꺼진다** | 영향 없음 |
| 부수효과 | 관리자앱에서 등록하면 `Users.mfa_enabled=true` → 고객앱 로그인에도 OTP 강제 | 없음 |
| 키 불일치 시 | 복호화 예외 → 잠김, 또는 평문 폴백으로 오동작 | 해당 없음 |
| 유출 반경 | 관리자 env 유출 = 전 고객 TOTP 비밀키 복호화 가능 | 관리자 env 유출 = 관리자 비밀키만 |
| 비용 | 인증기 앱 항목 1개 | 인증기 항목 2개("COBIL-ONE", "COBIL-ADMIN") |

**채택: 분리.** 인증기 항목 하나가 늘어나는 불편보다, 고객앱 설정이 관리자 보안을 끌 수 있는 구조와 키 복사 불가 제약이 훨씬 크다. 관리자앱은 `Users/{uid}.mfa_*` 를 **읽지도 쓰지도 않는다.**

**클레임도 분리한다.** 커스텀 클레임은 uid 당 하나라 두 앱이 공유한다. 고객앱은 `mfa_auth_time`, 관리자앱은 **`admin_mfa_auth_time`**. 같은 이름을 쓰면 한쪽 앱 인증이 다른 앱 세션의 `auth_time` 과 어긋나 서로를 무효화한다. 클레임을 쓸 때는 기존 클레임을 펼쳐서 보존한다(`{...existing, admin_mfa_auth_time}`) — 고객앱 라우트도 같은 방식이라 서로 지우지 않는다.

## 2. 데이터 모델

### 2-1. `Admins/{uid}` (기존 문서, 서버만 씀) — 비밀 아닌 상태값 추가

| 필드 | 타입 | 뜻 |
|---|---|---|
| `mfa_enabled` | bool | 등록 완료 여부. 없으면 false |
| `mfa_enrolled_at` | Timestamp | 등록 시각 |
| `mfa_grace_started_at` | Timestamp | 유예 시작(이 관리자의 첫 인증 API 호출 시각) |
| `mfa_grace_logins` | number | 유예 중 관측된 서로 다른 `auth_time` 개수 |
| `mfa_grace_last_auth_time` | number | 마지막으로 센 `auth_time`(초) |

`verifyAdmin` 이 이미 이 문서를 읽으므로 **추가 읽기 0회**로 강제 판정이 된다. 비밀값은 여기 두지 않는다(본인·모든 관리자가 읽을 수 있음).

### 2-2. `Admins/{uid}/Private/mfa` (신규, 서버 전용 — 규칙 매치 없음 = 클라이언트 전면 거부)

| 필드 | 타입 | 뜻 |
|---|---|---|
| `secret_enc` | string | 등록된 TOTP 비밀키, `iv:tag:cipher`(hex) AES-256-GCM |
| `pending_secret_enc` | string\|null | 등록 진행 중인 비밀키(setup 이 생성, enroll 이 확정) |
| `pending_created_at` | Timestamp\|null | 10분 지나면 무효 |
| `backup_code_hashes` | string[] | SHA-256(대문자·trim) 10개 |
| `last_totp_step` | number | 마지막으로 받아들인 TOTP 스텝(재사용 차단) |
| `fail_count` | number | 연속 실패 수 |
| `locked_until` | Timestamp\|null | 잠금 해제 시각 |

규칙 파일은 **바꾸지 않는다.** `match /Admins/{userId}` 에 하위 컬렉션 매치가 없고 와일드카드도 없어 기본 거부다(§0 근거). 배치 1 테스트에 규칙 문자열 확인 1건을 둔다(`Admins/{userId}` 블록 안에 `match /` 가 없음).

### 2-3. 환경변수

- `ADMIN_MFA_ENCRYPTION_SECRET` — 관리자 Vercel 프로젝트(Production, Preview 쓰면 Preview 도)에만. **32자 미만이면 미설정으로 취급.** 키 유도는 `scryptSync(env, 'cobil-admin-mfa-v1', 32)`.
- 사장님이 직접 생성해서 Vercel 에 붙여넣는다: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. 채팅·커밋·PLAN 에 값을 쓰지 않는다.
- 로컬 개발은 `.env.local` 에 임의 값(커밋 금지, 이미 gitignore 확인 후).

## 3. 정책 (순수 함수 `evaluateAdminMfa`)

입력: Admins 문서 데이터, 디코드된 토큰(`auth_time`, `admin_mfa_auth_time`), `nowMs`, `configured`(env 유효 여부).
출력: `{ outcome, patch? , grace? }`

| 조건 (위에서부터 첫 일치) | outcome | 비고 |
|---|---|---|
| `auth_time` 이 숫자가 아님 | `challenge`(등록자) / `enroll`(미등록) | 실패 폐쇄 |
| `mfa_enabled === true` 이고 `admin_mfa_auth_time === auth_time`(둘 다 숫자) | `ok` | |
| `mfa_enabled === true`, 불일치, `configured` | `challenge` | |
| `mfa_enabled === true`, 불일치, 미설정 | `not_configured` | 코드 검증 불가 |
| 미등록, `mfa_grace_started_at` 없음 | `grace` + patch{started_at=now, logins=1, last_auth_time} | |
| 미등록, `auth_time !== last_auth_time` | logins+1 한 값으로 아래 판정 + patch | 새 로그인만 센다(토큰 갱신은 `auth_time` 불변) |
| 미등록, `now - started_at <= 72h` 이고 `logins <= 3` | `grace` (남은 시간·횟수 포함) | 로그인 1·2·3회째 허용, **4회째 차단** |
| 그 외 미등록 | `enroll` | |

- 유예 판정은 env 와 무관하다(키가 없어도 유예 중이면 계속 쓸 수 있다).
- 동시 첫 호출 경합으로 `logins` 가 한 번 더 셀 수 있다 — 유예가 짧아지는 쪽이라 안전. `// ponytail: 비트랜잭션 증가, 과다 계수만 가능(안전측)` 주석.
- 상수: `ADMIN_MFA_GRACE_MS = 72*3600*1000`, `ADMIN_MFA_GRACE_LOGINS = 3`, `ADMIN_MFA_CLAIM = 'admin_mfa_auth_time'`, `ADMIN_MFA_ISSUER = 'COBIL-ADMIN'`, `MAX_FAILS = 10`, `LOCK_MS = 15*60*1000`, `PENDING_TTL_MS = 10*60*1000`.

## 4. 서버 강제

### 4-1. `lib/auth/verifyAdmin.ts`
- 시그니처: `verifyAdmin(req, opts?: { mfaPending?: boolean })`. 반환 `AdminSession` 에 `mfa: { outcome, grace? }` 추가.
- 토큰·Admins 확인 뒤 `evaluateAdminMfa` 호출, `patch` 가 있으면 `Admins/{uid}` 에 `update`.
- `mfaPending` 이 아니면: `challenge` → `throw Error('AUTH_MFA_REQUIRED')`, `enroll` → `'AUTH_MFA_ENROLL_REQUIRED'`, `not_configured` → `'AUTH_ADMIN_MFA_NOT_CONFIGURED'`. 기존 라우트는 `includes('AUTH')` → 401 로 매핑되고 본문 `error` 에 코드가 그대로 실린다. **기존 라우트 19개 파일은 수정하지 않는다.**
- `mfaPending: true` 는 **`src/app/api/admin/mfa/**` 에서만** 쓴다. 이것이 허용목록이다. 테스트가 `src/app` 전체를 읽어 이 밖에서 `mfaPending` 문자열이 나오면 실패시킨다.

### 4-2. `lib/api-auth.ts` `verifyAdmin` (B 도우미)
- 역할 판정(`Users.role`)은 **그대로 둔다**(이번 범위 아님). 역할 통과 뒤 `Admins/{uid}` 를 읽어 같은 `evaluateAdminMfa` 적용.
- Admins 문서가 없으면 `{ error: 'AUTH_FORBIDDEN_ADMIN_DOC_MISSING', status: 403 }` (MFA 상태를 알 수 없으니 실패 폐쇄).
- 결과: `challenge` → `{error:'AUTH_MFA_REQUIRED',status:401}`, `enroll` → `{error:'AUTH_MFA_ENROLL_REQUIRED',status:401}`, `not_configured` → `{error:'ADMIN_MFA_NOT_CONFIGURED',status:503}`.
- 현재 catch 가 모든 예외를 `'Invalid token or server error'` 401 로 덮으므로, 위 판정은 try 안에서 **반환**으로 처리한다(예외로 던지지 않는다).
- 토큰 디코드 결과에 `auth_time`·커스텀 클레임이 들어오는지 테스트 1건으로 확인(`verify-firebase-token.ts` 는 payload 를 검증 후 반환 — 필드 누락 시 정책이 실패 폐쇄로 동작).

### 4-3. 상태 코드 정리
- `/api/admin/mfa/*` 와 B 도우미: 키 누락 = **503 `ADMIN_MFA_NOT_CONFIGURED`**.
- A 도우미 사용 라우트: 401 + 본문 `AUTH_ADMIN_MFA_NOT_CONFIGURED`(라우트 19개를 고치지 않기 위한 절충. 화면은 상태 API 로 판정하므로 사용자에게는 같은 "설정 누락" 화면이 뜬다).

## 5. API — 전부 `src/app/api/admin/mfa/*`, `verifyAdmin(req, { mfaPending: true })`

| 라우트 | 요청 | 동작 | 응답 |
|---|---|---|---|
| `GET status` | — | 정책 평가(유예 계수 포함) | `{ outcome, enrolled, configured, grace:{msLeft, loginsLeft}\|null, backupCodesLeft\|null }` |
| `POST setup` | — | 등록자는 `outcome==='ok'` 필수(재등록). 새 비밀키 생성 → `pending_secret_enc` 저장 | `{ otpauthUrl, secret }` (화면 표시용, 저장은 서버만) |
| `POST enroll` | `{ code }` | pending 10분 이내·코드 일치 확인 → `secret_enc`로 승격, 백업코드 10개 생성·해시 저장, `Admins.mfa_enabled=true`, 클레임 설정, 감사 `ADMIN_MFA_ENROLL` | `{ backupCodes, refreshToken:true }` |
| `POST verify` | `{ code }` | 잠금 확인 → 6자리 숫자면 TOTP(스텝 > `last_totp_step`), 아니면 백업코드(트랜잭션으로 소모) → 성공 시 `fail_count=0`, 클레임 설정, 감사 `ADMIN_MFA_VERIFY`. 실패 시 `fail_count+1`, 10회면 `locked_until=now+15m`, 감사 `ADMIN_MFA_VERIFY_FAIL` | 성공 `{ refreshToken:true, backupCodesLeft }` / 실패 400 / 잠김 429 |
| `POST backup-codes` | — | `outcome==='ok'` 필수. 10개 재발급(기존 폐기), 감사 `ADMIN_MFA_BACKUP_REGEN` | `{ backupCodes }` |
| `POST reset` | `{ targetUid }` | 호출자 `superAdmin` + `outcome==='ok'` 필수, 본인 금지(본인은 재등록 사용). `Private/mfa` 삭제 + `Admins/{target}` 의 `mfa_enabled=false`, `mfa_enrolled_at` 삭제. 유예 필드는 **그대로 두어** 대상은 다음 로그인에 바로 등록 화면. 감사 `ADMIN_MFA_RESET` | `{ success:true }` |

공통:
- env 가 없거나 32자 미만이면 setup·enroll·verify·backup-codes 는 **Firestore 에 아무것도 쓰지 않고** 503 `ADMIN_MFA_NOT_CONFIGURED`.
- 레이트리밋(인메모리) `checkRateLimit('admin_mfa_<route>_<uid>', 10, 900)` 는 보조. 실제 방어는 Firestore `fail_count/locked_until`.
- 클레임 설정: `getAuth().getUser(uid).customClaims` 를 펼친 뒤 `admin_mfa_auth_time: decoded.auth_time`. 클라이언트는 응답의 `refreshToken:true` 를 보고 `getIdToken(true)`.
- 감사: 기존 `logAuditEvent(action, session, { targetUid|targetId, ... })` → `AdminLogs`. 코드·비밀키·백업코드 원문은 절대 넣지 않는다.
- 비밀키 복호화 실패(키 교체·변조)는 평문 폴백 없이 예외 → 503 `ADMIN_MFA_NOT_CONFIGURED` 가 아니라 500 `ADMIN_MFA_DECRYPT_FAILED`(키가 **있는데** 안 맞는 경우라 구분). 복구는 §8 초기화.

## 6. 화면 흐름 (클라이언트)

- **라우트 변경 없음.** 로그인 페이지는 그대로(`/` 로 이동). `AuthContext` 마지막 분기의 `children` 을 `<AdminMfaGate>{children}</AdminMfaGate>` 로 감싼다.
- `AdminMfaGate`: 관리자이고 인증 경로(`/login`, `/forgot-password`)가 아니면 `GET /api/admin/mfa/status` 호출, 창 포커스 복귀 때 재호출(다른 기기에서 인증하면 이 세션 클레임이 무효가 되기 때문).

| status.outcome | 화면 |
|---|---|
| 로딩 | 기존 "인증 정보를 확인 중입니다" 와 같은 스피너 |
| `ok` | children |
| `grace` | children + 상단 노란 배너 "2차인증 등록까지 N일 또는 로그인 M회 남았습니다 [지금 등록]" → `/security` |
| `challenge` | 코드 입력 카드(6자리, `inputMode="numeric"`, `autoComplete="one-time-code"`) + "백업코드로 로그인" 토글 + 로그아웃 버튼. 성공 → `getIdToken(true)` → status 재조회 |
| `enroll` | 등록 패널 강제(닫기 없음) + 로그아웃 버튼 |
| `not_configured` | "관리자 2차인증 서버 설정(ADMIN_MFA_ENCRYPTION_SECRET)이 누락되었습니다. 개발 담당에게 알려주세요." + 로그아웃 |
| 429 | "10회 실패로 15분간 잠겼습니다. HH:mm(KST) 이후 다시 시도" |

- **등록 패널** (`MfaEnrollPanel`): `setup` 호출 → QR(`qrcode.react` `QRCodeSVG`) + 4자리씩 끊은 수동 입력 키 → 6자리 입력 → `enroll` → 백업코드 10개 표시(복사, `.txt` 저장은 `Blob` + `a[download]`), "안전한 곳에 저장했습니다" 체크 전에는 [완료] 비활성 → `getIdToken(true)` → status 재조회.
- **`/security` 페이지**(신규 라우트): 등록 상태, 남은 백업코드 수, [재등록](인증기 교체), [백업코드 재발급]. 유예 중 자발 등록도 여기서.
- **관리팀 화면**(`/admin-team`): 최고관리자에게만 각 행에 [2차인증 초기화] 버튼 + 확인창 → `POST reset`.
- 시각은 모두 KST(`formatKstDateTime`).

## 7. 배포 안전 (잠김 방지) — 이 순서를 어기면 안 된다

1. **키 먼저**: 사장님이 새 키를 만들어 Vercel COBIL-admin **Production**(+ Preview 사용 시 Preview)에 `ADMIN_MFA_ENCRYPTION_SECRET` 로 등록. 기존 배포에는 영향 없다(코드가 아직 안 읽음).
2. **배치 1·2 는 한 번에 push.** 배치 1(서버 강제)만 먼저 나가면 유예가 시작되는데 등록 화면이 없어서, 3일 뒤 전원 잠긴다. 두 배치 모두 로컬 커밋 + 하네스 PASS 후 push 1회.
3. 배포 확인: `/api/health` → 사장님 계정 로그인 → 노란 배너 확인(유예 1회째) → `/security` 에서 등록 → 백업코드 저장 → 로그아웃·재로그인 → 코드 입력 화면 → 통과 → 환불 목록 등 A·B 도우미 라우트 각 1개 정상 응답.
4. 다른 관리자에게 3일 안에 등록 안내.
5. **되돌리기**: Vercel "Instant Rollback" 으로 이전 배포. 새 Firestore 필드·클레임은 옛 코드가 무시하므로 데이터 되돌릴 것 없음. 별도 끄기 스위치를 두지 않는 이유가 이것(롤백이 곧 스위치).

## 8. 복구 경로

| 상황 | 방법 |
|---|---|
| 폰 분실, 백업코드 있음 | 코드 입력 화면에서 백업코드 → `/security` 재등록 |
| 폰·백업코드 모두 분실, 다른 최고관리자 있음 | 최고관리자가 `/admin-team` 에서 초기화 → 다음 로그인에 등록 화면 |
| 유일한 최고관리자(사장님)가 모두 분실 | Firebase 콘솔(my-db-e82f3) → Firestore → `Admins/{본인uid}/Private/mfa` 문서 삭제, `Admins/{본인uid}` 의 `mfa_enabled` 를 false 로 → 다음 로그인에 등록 화면. 콘솔 로그인은 Google 계정 자체 2단계 인증으로 보호된다 |
| 키 교체·분실(`ADMIN_MFA_DECRYPT_FAILED`) | 새 키 등록 후 위 콘솔 절차로 전원 초기화 → 재등록 |

초기화는 비밀번호만 가진 공격자에게 "다음 로그인 때 자기 인증기를 등록"할 창을 준다. 그래서 초기화는 최고관리자 + 2차인증 통과 세션에서만, 감사로그 필수.

## 9. 구현 배치 (2개, **push 는 둘 다 끝난 뒤 1회**)

**배치 1 — 서버 강제·API** (verify = `npm run harness`)
1. `src/lib/auth/adminMfa.ts` (신규: base32·TOTP `matchTotpStep(secret, code, nowMs) → step|null`·AES-GCM 암복호화(평문 폴백 없음)·백업코드 생성/해시·`isAdminMfaConfigured()`) — 200줄 이하
2. `src/lib/auth/adminMfa.test.ts` (신규)
3. `src/lib/auth/adminMfaPolicy.ts` (신규: 상수 + `evaluateAdminMfa`)
4. `src/lib/auth/adminMfaPolicy.test.ts` (신규)
5. `src/lib/auth/adminMfaStore.ts` (신규: `Private/mfa` 읽기, 실패 기록·잠금, 백업코드 소모 트랜잭션, 클레임 설정)
6. `src/lib/auth/verifyAdmin.ts` (§4-1)
7. `src/lib/auth/verifyAdmin.test.ts`
8. `src/lib/api-auth.ts` (§4-2)
9. `src/lib/api-auth.test.ts`
10. `src/app/api/admin/mfa/status/route.ts` (신규)
11. `src/app/api/admin/mfa/setup/route.ts` (신규)
12. `src/app/api/admin/mfa/enroll/route.ts` (신규)
13. `src/app/api/admin/mfa/verify/route.ts` (신규)
14. `src/app/api/admin/mfa/backup-codes/route.ts` (신규)
15. `src/app/api/admin/mfa/reset/route.ts` (신규)
16. `src/app/api/admin/mfa/mfa.test.ts` (신규)

> 파일 수가 10을 넘는다(신규 소형 파일 위주). 디스패치할 때 1a(1~9) / 1b(10~16)로 나눠 순차 실행해도 된다 — 1b 가 1a 의 함수를 쓰므로 병렬 금지.

**배치 2 — 화면**
1. `src/hooks/useAdminMfa.ts` (신규: status·setup·enroll·verify·backup·reset 호출, `getIdToken(true)` 처리)
2. `src/components/auth/AdminMfaGate.tsx` (신규)
3. `src/components/auth/MfaCodeForm.tsx` (신규)
4. `src/components/auth/MfaEnrollPanel.tsx` (신규)
5. `src/app/security/page.tsx` (신규)
6. `src/contexts/AuthContext.tsx` (children 감싸기만, 3줄 이내)
7. `src/components/Sidebar.tsx` ("보안(2차인증)" NavItem 1줄)
8. `src/app/admin-team/page.tsx` (최고관리자용 초기화 버튼)
9. `package.json` / `package-lock.json` (`qrcode.react ^4.2.0` — 고객앱과 같은 버전, 의존성 없음. audit 게이트 확인)

- 규칙 파일(`firestore.rules`)·인덱스·MY-DB: **변경 없음.**
- 배치 2 완료 조건: `npm run harness` exit 0 + 브라우저 주행 스크린샷(로컬, 테스트 관리자 계정): 로그인 → 배너 → `/security` 등록 → 백업코드 → 로그아웃 → 재로그인 → 코드 입력 → 대시보드. 틀린 코드 1회 화면 포함.
- `Sidebar.tsx` 는 문의 답변 설계(`docs/design/support-replies`) 배치와 겹친다 → 두 배치를 **병렬로 돌리지 않는다.**

## 10. 테스트 표

**`adminMfa.test.ts`**
- RFC 6238 부록 B(SHA1, 비밀 `"12345678901234567890"`)의 6자리 끝자리: T=59 → `287082`, T=1111111109 → `081804`, T=1111111111 → `050471`, T=1234567890 → `005924`, T=2000000000 → `279037`.
- `matchTotpStep` 은 ±1 스텝 허용, ±2 거부, 반환 스텝 값 확인.
- 암복호 왕복 / env 없음 → `ADMIN_MFA_NOT_CONFIGURED` 예외 / env 31자 → 미설정 / 태그 1바이트 변조 → 예외 / `:` 3조각 아닌 입력 → 예외(평문 반환 금지) / 다른 키로 복호 → 예외.
- 백업코드: 10자, 혼동문자(0,O,1,I) 없음, 해시는 소문자·공백 입력과 같은 값.

**`adminMfaPolicy.test.ts`** — §3 표의 행마다 1건 이상(최소 12건): 일치 ok / 불일치 challenge / 클레임 없음 challenge / 등록자+미설정 not_configured / 미등록 첫 호출 grace+patch / 같은 `auth_time` 재호출은 계수 안 늘어남 / 3회째 grace / 4회째 enroll / 71시간59분 grace / 72시간+1초 enroll / 미등록+미설정이어도 grace / `auth_time` 문자열이면 실패 폐쇄 / 클레임은 있는데 `mfa_enabled` false 면 미등록 취급.

**`verifyAdmin.test.ts`, `api-auth.test.ts`** — 두 도우미 각각: 등록자 불일치 → MFA_REQUIRED, 유예 만료 → ENROLL_REQUIRED, `mfaPending` 은 통과하고 `mfa.outcome` 반환, 유예 patch 가 `Admins` 에 1회 쓰임, 기존 통과 케이스 유지. B 도우미: Admins 문서 없음 → 403, 미설정 → 503.

**`mfa.test.ts`** (거부 케이스는 **부수효과 0회**까지 단언)
- verify: 틀린 코드 → 400, `setCustomUserClaims` 0회, `fail_count` +1 / 10회째 → 429 이고 이후 **맞는 코드도** 429·클레임 0회 / 맞는 코드 → 클레임 `admin_mfa_auth_time == auth_time`, 기존 클레임 보존, `fail_count` 0 / 같은 스텝 재사용 → 400 / 백업코드 1회 성공 후 같은 코드 400.
- enroll: pending 없음 → 400 / pending 10분 경과 → 400 / 성공 → 백업코드 10개 반환, 저장은 해시만(원문이 Firestore 호출 인자에 없음).
- setup: 이미 등록 + `outcome!=='ok'` → 401, pending 쓰기 0회.
- env 없음: setup·enroll·verify 503, Firestore 쓰기 0회.
- reset: 비최고관리자 403·삭제 0회 / 본인 400 / 최고관리자 → `Private/mfa` 삭제 + `mfa_enabled=false` + 감사 1회.
- 허용목록: `src/app` 아래 `.ts` 파일 중 `mfaPending` 문자열을 가진 파일이 전부 `src/app/api/admin/mfa/` 아래인지.
- 규칙: `firestore.rules` 의 `match /Admins/{userId} {` 블록에 하위 `match` 가 없음.
