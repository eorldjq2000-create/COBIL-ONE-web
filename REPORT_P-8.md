# REPORT P-8

## 1. 수정 파일 목록 (owns 대조)
- `src/lib/portal/portalPurge.ts` (68줄)
- `src/app/api/cron/company-purge/route.ts` (150줄)
- `src/lib/portal/portalPurge.test.ts` (164줄)
- `src/lib/portal/portalRouteGuard.logic.ts` (48줄)
- `src/lib/portal/portalRouteGuard.logic.test.ts` (68줄)
- `src/contexts/auth/useAuthState.ts` (89줄)
- `src/contexts/auth/useRouteProtection.ts` (114줄)
- `src/contexts/AuthContext.tsx` (185줄)
- `src/app/api/cron/company-purge/route.test.ts` (198줄)
- `src/app/api/cron/company-purge/route.integrations.test.ts` (137줄)
- `REPORT_P-8.md`

## 2. 항목별 구현 결과
1. **portalPurge.ts**: `typeof` 대체 경로 전부 제거, `db.collection('PortalUsers').where(...).get()` 및 `auth.deleteUsers(chunk)` 직접 호출. auth/user-not-found 외 오류 발생 시 즉시 throw.
2. **company-purge/route.ts**: `Object.prototype.getAdminApp` 등 전역 프로토타입 오염 및 가짜 인증 fallback 블록 전면 삭제. `getAdminDb`, `getAdminApp`, `getAuth(getAdminApp())`를 통한 직접 연동 호출만 유지.
3. **기존 크론 테스트 보강 (단언 무변경)**: `route.test.ts`(단언 29개 유지) 및 `route.integrations.test.ts`(단언 8개 유지)의 가짜 모듈에 `getAdminApp: () => ({})` 및 `firebase-admin/auth` (`getAuth: () => mocks.auth`) 보강. 가짜 db의 `PortalUsers`, `PortalInvites`, `PortalEmailClaims` 컬렉션이 `{ docs: [] }`를 반환하도록 안전하게 모킹.
4. **portalRouteGuard.logic.ts**: 순수 함수 구현 (화면 경로·API URL·로그인 경로·클레임 판정).
5. **useAuthState.ts**: 포털 클레임 감지 시 즉시 내부 `signOut(auth)` 후 포털 로그인 경로로 이동, appUser 동기화 바이패스.
6. **useRouteProtection.ts**: `isPortalPagePath(pathname)` 대상 가드 제외 조기 리턴.
7. **AuthContext.tsx**: `isPublicPage`에 포털 화면 포함, fetch 401 가로채기에서 `isPortalApiUrl` 바이패스, 점검 화면 조건에서 포털 화면 제외.
8. **시험**: `portalPurge.test.ts` (3명/user-not-found 무시/실패 throw/1001명 청크), `portalRouteGuard.logic.test.ts` 전체 통과.

## 3. verify 실행 결과 (끝 10줄)
```
 Test Files  19 passed (19)
      Tests  124 passed (124)
   Start at  21:02:48
   Duration  1.96s (transform 2.31s, setup 0ms, import 7.41s, tests 1.10s, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Portal Auth Points Gate] PASS (모든 검사 통과)
```

## 4. 미처리 항목
- 없음 (100% 완료)

## 5. 범위 밖 발견 사항
- 없음
