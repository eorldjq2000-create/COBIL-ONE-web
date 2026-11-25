# REPORT_C-LIC2

## 바꾼 파일 목록 및 줄 수 (`wc -l`)

| 줄 수 | 파일 | 구분 |
| ---: | :--- | :--- |
| 47 | `src/server/local/licenseWriteGuard.ts` | 신규 |
| 196 | `src/server/local/licenseClient.ts` | 수정 |
| 192 | `src/server/http/defineRoute.ts` | 수정 |
| 25 | `src/server/auth/browserSessionCookie.ts` | 수정 |
| 164 | `src/app/api/v2/local-auth/route.ts` | 수정 |
| 109 | `src/app/api/v2/me/license/route.ts` | 수정 |
| 194 | `src/components/local/LicenseStatusBanner.tsx` | 수정 |
| 151 | `src/lib/v2/localAuthClient.ts` | 수정 |
| 129 | `src/app/[lang]/register/hooks/useRegisterMasterForm.ts` | 수정 |
| 98 | `src/app/api/v2/local-auth/__tests__/localAuthLicense.test.ts` | 신규 |
| 48 | `src/components/local/__tests__/LicenseStatusBanner.license.ui.test.tsx` | 신규 |
| 70 | `src/server/local/__tests__/licenseWriteGuard.test.ts` | 신규 |
| 32 | `src/lib/v2/__tests__/localLicenseLogin.test.ts` | 신규 |

## `verify` 실행 결과 (exit 0, 마지막 20줄)

```text
 Test Files  9 passed (9)
      Tests  36 passed (36)
   Start at  07:12:01
   Duration  1.74s (transform 513ms, setup 0ms, import 3.27s, tests 345ms, environment 1.33s)


 RUN  v4.1.12 A:/lanes/lv1-license

(node:36436) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
Not implemented: navigation to another Document
(node:52608) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:93492) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  3 passed (3)
      Tests  20 passed (20)
   Start at  07:12:04
   Duration  5.82s (transform 356ms, setup 0ms, import 1.49s, tests 578ms, environment 3.18s)
```

## 남은 막음 / 계약 밖 항목

- 쓰기 차단은 `src/server/http/defineRoute.ts` 한 곳에만 적용됨. `defineRoute`를 사용하지 않는 쓰기 라우트(`onboarding`, `billing webhook`, `files upload`, `invites accept`, `local-ai`)는 이 계약 범위 밖임.
