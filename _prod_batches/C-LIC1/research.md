# C-LIC1 조사 산출물 (research.md)

> 레인 `A:/lanes/lv1-license` (브랜치 lv1-license, 기준 local-v1-int 3e37f071). 조사 클로드 11-26. AGENTS.md 읽음(19게이트, 줄 199 이하, 비밀값 규칙, 기능 삭제 금지).
> 기준 계약 = 운영 Worker(`A:/lanes/lv1-license-worker` src/licenseGatewayWorker.ts·licenseGatewayService.ts). 응답 봉투 `{ok:false,error:{code,message,details}}`(licenseGatewayWorker.ts:131).

## ① 고칠 곳 — 파일:줄 + 지금 글자
| 파일:줄 | 지금 글자(파일 안 등장 횟수) | 바꿀 것 |
|---|---|---|
| src/server/local/licenseClient.ts:45 | `  INVALID_TOKEN: '유효하지 않거나 만료된 라이선스 티켓입니다',` (1회) | 아래에 SESSION_SUPERSEDED·LICENSE_INACTIVE·DEVICE_MISMATCH 문구 |
| src/server/local/licenseClient.ts:140 | `const code = String(json?.error?.code ?? '');` (1회) | 아래에 reason 한 줄 |
| src/server/local/licenseClient.ts:142 | `if (code === 'LICENSE_SUSPENDED') throw new LicenseClientError(code, 403, PUBLIC_MESSAGES[code]);` (1회) | LICENSE_INACTIVE+suspended 도 LICENSE_SUSPENDED |
| src/server/local/licenseClient.ts:143 | `if (code === 'LICENSE_EXPIRED') {` (1회) | LICENSE_INACTIVE+expired 도 읽기 전용 결과 |
| src/server/local/licenseClient.ts:147 | `if (res.status === 401) throw new LicenseClientError('INVALID_TOKEN', 401, PUBLIC_MESSAGES.INVALID_TOKEN);` (1회) | 아래에 "그 밖의 4xx 는 throw" |
| src/server/local/licenseClient.ts:164 | `async function postLicenseServer<T>(` (1회) | export |
| src/server/auth/browserSessionCookie.ts:3 | `function isCookieSecure(request: Request): boolean {` (1회) | export |
| 새 파일 | src/server/local/licenseSession.ts, src/server/local/licenseUpdates.ts + 시험 3개 | |

지금 동작(HEAD): Worker verify 의 409 SESSION_SUPERSEDED·403 LICENSE_INACTIVE·403 DEVICE_MISMATCH·429 IP_BLOCKED·400 이 :140-147 어디에도 안 걸려 :152 오프라인 티켓으로 빠진다 → 다른 PC 로그인·정지·만료여도 48시간 동안 쓰기 가능.

설계 결정(클로드):
- 기존 SESSION_KICKED_BY_NEW_DEVICE·LICENSE_SUSPENDED·LICENSE_EXPIRED 분기는 그대로 둔다(옛 Node 서버 호환, 기존 시험 localRuntime.test.ts:107-111 유지 — 이름 변경 없음).
- 401 은 기존 :147 대로 INVALID_TOKEN(TOKEN_EXPIRED 포함). 나머지 4xx 는 서버 code 그대로 throw, 5xx·통신 실패·JSON 깨짐만 오프라인.
- transferLicenseSeat 입력 변경은 me/license route 와 같이 바꿔야 tsc 가 깨지지 않으므로 C-LIC2 로 미룬다.
- 매니페스트 서명 문자열은 W-LIC1 src/manifestSignature.ts 와 글자 같음: `cobil-manifest-v1\n{version}\n{channel}\n{sha256 소문자}\n{downloadUrl}`.
- 기기 지문 = sha256(hostname|platform|arch|cpu0 model|totalmem). 호스트 이름이 바뀌면 DEVICE_MISMATCH → 다시 로그인(ponytail 주석).
- 보안 관찰(이 계약 밖, 보고 항목): verifyAccessToken.ts:31-51 verifyWithLicenseKey 는 로컬 모드에서 라이선스 키로 서명된 iss cobil-license-server·aud cobil-desktop 토큰을 접근 토큰으로 받는다 — Worker 라이선스 티켓도 같은 iss/aud 라 접근 토큰으로 통한다.

## ② 영향 범위 — 명령과 결과
- 명령: `grep -rln -e getLicenseStatus -e postLicenseServer -e isCookieSecure -e browserSessionCookie src`
- 결과: src/app/api/v2/local-auth/route.ts, src/app/api/v2/me/license/route.ts, src/app/api/v2/me/route.ts, src/app/api/v2/me/session/route.ts, src/server/auth/browserSessionCookie.ts, src/server/local/licenseClient.ts, src/server/local/__tests__/localRuntime.test.ts
- owns: licenseClient.ts·browserSessionCookie.ts·새 파일·새 시험. 금지에 이름: local-auth/route.ts·me/license/route.ts·me/route.ts·me/session/route.ts(C-LIC2 몫 또는 무관), localRuntime.test.ts(그대로 통과해야 함).

## ③ HEAD verify
- 명령: `npx tsc --noEmit && npx vitest run src/server/local/__tests__/localRuntime.test.ts src/server/onboarding/__tests__/localOnboardingLicense.test.ts` (HEAD 3e37f071, remote-verify)
- 결과: exit 0 — tsc 0, 2 files 9 passed (로그 A:/lanes/_rv/my-db-3e37f071-20261126_0559.log, 사본 head-verify.txt). 새 시험 3개는 아직 없다.
