# C-LIC2 조사 산출물 (research.md)

> 레인 `A:/lanes/lv1-license` (브랜치 lv1-license). 기준 = C-LIC1 병합 뒤 커밋(라이선스 클라이언트 4xx 계약·licenseSession·licenseUpdates).
> 조사 클로드 11-26. 줄 번호 중 licenseClient.ts 는 C-LIC1 병합 뒤 다시 잰다(아래 ※).

## ① 고칠 곳 — 파일:줄 + 지금 글자
| 파일:줄 | 지금 글자(파일 안 등장 횟수) | 바꿀 것 |
|---|---|---|
| src/server/http/defineRoute.ts:17 | `import type { ProfilePermission } from '@/lib/v2/profile';` (1회) | 아래에 licenseWriteGuard import |
| src/server/http/defineRoute.ts:75 | `const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);` (1회) | 아래에 `if (isWrite) await assertLocalLicenseWritable(req, authUser.id);` |
| src/server/auth/browserSessionCookie.ts (clearBrowserSession) | `for (const name of ['cobil_auth_token', 'session', 'session_token', 'next-auth.session-token']) {` (1회) | 목록 끝에 `'cobil_license_ticket'` — local-auth logout·me/session DELETE 두 로그아웃 길이 모두 이 함수를 지난다 |
| src/app/api/v2/local-auth/route.ts:21-25 | loginSchema (1회) | 그대로. 새 licenseLoginSchema(action 'license_login', consents 선택) 를 union 에 |
| src/app/api/v2/local-auth/route.ts:118 | `return attachBrowserSession(Response.json({ session }), req, signed.token, authUser);` (login·signup 2회 → login 블록 안 :118 로 좁힘) | 티켓 쿠키 발급 뒤 붙이기(실패해도 로그인은 성공) |
| src/app/api/v2/local-auth/route.ts:130 뒤 | Bearer 검증 블록 끝 `}` | license_login 분기 |
| src/app/api/v2/me/license/route.ts:30-37 | readCookieValue (1회) | 삭제(readLicenseTicket 로 대체, 쓰는 곳 :79 하나) |
| src/app/api/v2/me/license/route.ts:77-82 | 티켓·브라우저 지문 읽기 | readLicenseTicket + computeDeviceFingerprint(서버 지문 — 티켓이 서버 지문으로 발급됨) |
| src/app/api/v2/me/license/route.ts:100-101 | `companyHint: input.companyHint ?? ctx.companyId,` / `deviceFingerprint: input.deviceFingerprint,` | 회사 legal_name 조회 / 서버 지문 |
| src/app/api/v2/me/license/route.ts:105-111 | transferLicenseSeat({…operatorId, companyHint}) | `{ token, fromUserId, toUserId, reason }` (Worker transferSchema 와 같음, licenseGatewayWorker.ts:37-42) |
| src/server/local/licenseClient.ts ※ | `export const transferLicenseSeat = (input: { fromUserId: string; toUserId: string; reason: string; operatorId: string; companyHint?: string }, f?: typeof fetch) =>` (1회) | `input: { token: string; fromUserId: string; toUserId: string; reason: string }` |
| src/components/local/LicenseStatusBanner.tsx:19 | `  expires_at?: string \| number \| null;` (1회) | 아래 `daysRemaining?`·`licenseExpiresAt?` |
| src/components/local/LicenseStatusBanner.tsx:38 | `const rawExp = raw.expiresAt ?? raw.expires_at ?? null;` (1회) | licenseExpiresAt 먼저 |
| src/components/local/LicenseStatusBanner.tsx:42 | `const rawDays = typeof raw.remainingDays === 'number'` (1회) | daysRemaining 먼저 |
| src/components/local/LicenseStatusBanner.tsx:99 | `if (!res.ok) {` (1회) | 앞에 409 → signOut + 로그인 화면 |
| src/lib/v2/localAuthClient.ts 끝 | `getLocalAuthClient` 닫는 `}` 뒤 | requestLocalLicenseLogin(consents) |
| src/app/[lang]/register/hooks/useRegisterMasterForm.ts:95 | `try { sessionStorage.removeItem('w4:onboarding'); } catch {}` (1회) | 앞에 requestLocalLicenseLogin(약관 3종 버전) |
| 새 파일 | src/server/local/licenseWriteGuard.ts + 시험 4개 | |

버그(HEAD 실측): GET /api/v2/me/license 는 getLicenseStatus 결과(`daysRemaining`·`licenseExpiresAt`)를 그대로 돌려주는데(defineRoute 는 핸들러 결과를 본문으로, defineRoute.ts:162) 배너는 `remainingDays`·`expiresAt` 만 읽는다(:38·:42) → 날짜 '-', 남은 일 0 → 활성 라이선스도 항상 1일 경고. 옛 이름은 기존 시험(LicenseStatusBanner.ui.test.tsx:50 등)이 쓰므로 남긴다.

설계 결정(클로드):
- 쓰기 차단은 defineRoute 한 곳(쓰기 라우트 공통 길). 로컬 모드 + 쓰기 메서드만. 면제: /api/v2/me/license(코드 등록·이관), /api/v2/exports·/api/v2/analytics/export·/api/v2/documents/hwp/export(읽기 전용 기간에도 자기 자료 반출).
- 티켓 없음 403 LICENSE_TICKET_REQUIRED, 사용자 다름 403 LICENSE_USER_MISMATCH, 읽기 전용 403 LICENSE_READ_ONLY, 다른 PC 로그인 409 SESSION_SUPERSEDED(C-LIC1 이 던짐). 쓸 수 있음 결과만 sha256(티켓) 키로 5분 캐시(ponytail: 프로세스 메모리).
- 티켓 발급: local-auth login 마다 Worker /api/v1/auth/login(서버 지문). 실패해도 로그인 성공(쓰기만 막힘). 가입 직후에는 라이선스가 아직 없으므로(onboarding 이 활성화) 훅이 onboarding 뒤 license_login 을 부르고 약관 동의 3종을 함께 보낸다.
- companyHint 는 클라이언트 입력을 쓰지 않고 app.company.legal_name — 온보딩도 company_name(=legal_name)을 넘긴다(onboarding/service.ts:53). Worker 이관 권한이 같은 hint 를 본다.
- 로그아웃 쿠키 정리는 clearBrowserSession 목록에 한 줄(두 길 모두 지남) — 쿠키 지우기는 이름·Path 로 맞추므로 SameSite 가 달라도 지워진다.
- 보안 관찰(보고 항목): 쓰기 라우트 중 defineRoute 를 안 쓰는 것(onboarding·billing webhook·files upload·invites accept·local-ai)은 이 차단 밖. 업체명 128자 초과는 Worker activate 가 거부(onboarding 도 같음).

## ② 영향 범위 — 명령과 결과
- 명령: `grep -rln -e transferLicenseSeat -e clearBrowserSession -e readCookieValue -e LicenseStatusBanner -e useRegisterMasterForm -e getLocalAuthClient src`
- 결과는 계약 작성 때 C-LIC1 병합 커밋에서 다시 돌려 impact_source 에 옮긴다.
- defineRoute 를 부르는 시험 중 COBIL_LOCAL_MODE='true' 를 켜는 것 없음 → 차단이 기존 시험을 건드리지 않는다.
- w4_onboarding.ui.test.tsx 는 로컬 모드 분기를 타지 않는다(:38-53 은 클라우드 가입) → 훅 추가 호출이 fetch 횟수 단언(:96·:123)을 깨지 않는다.

## ③ HEAD verify
- C-LIC1 병합 뒤 remote-verify 로 잰다(기존 시험 묶음: localRuntime·licenseClientContract·licenseSession·LicenseStatusBanner.ui·w4_onboarding.ui·localAuthToken·requestCompany).
