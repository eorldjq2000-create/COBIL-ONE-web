# REPORT_C-LIC1

## 1. 바꾼 파일 목록 (`owns` 범위 내)
- `src/server/local/licenseClient.ts` (4xx 오류 표 및 `postLicenseServer` export)
- `src/server/auth/browserSessionCookie.ts` (`isCookieSecure` export)
- `src/server/local/licenseSession.ts` (신규: 라이선스 로그인·티켓 쿠키·디바이스 지문 도우미)
- `src/server/local/licenseUpdates.ts` (신규: 서명된 업데이트 매니페스트 검증·SHA256 검증 도우미)
- `src/server/local/__tests__/licenseClientContract.test.ts` (신규)
- `src/server/local/__tests__/licenseSession.test.ts` (신규)
- `src/server/local/__tests__/licenseUpdates.test.ts` (신규)

## 2. `verify` 실행 결과 (exit code: 0)
```text
 RUN  v4.1.12 A:/lanes/lv1-license

 Test Files  5 passed (5)
      Tests  19 passed (19)
   Start at  06:39:19
   Duration  623ms (transform 184ms, setup 0ms, import 1.26s, tests 104ms, environment 0ms)
```

## 3. 각 파일 줄 수 (`<= 199` 확인)
- `183` `src/server/local/licenseClient.ts`
- `58` `src/server/local/licenseSession.ts`
- `73` `src/server/local/licenseUpdates.ts`
- `23` `src/server/auth/browserSessionCookie.ts`
- `64` `src/server/local/__tests__/licenseClientContract.test.ts`
- `51` `src/server/local/__tests__/licenseSession.test.ts`
- `61` `src/server/local/__tests__/licenseUpdates.test.ts`
