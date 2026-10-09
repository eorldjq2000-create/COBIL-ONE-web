# REPORT P-8

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/portal/portalPurge.ts` (신규, 90줄)
- `src/lib/portal/portalPurge.test.ts` (신규, 148줄)
- `src/lib/portal/portalRouteGuard.logic.ts` (신규, 51줄)
- `src/lib/portal/portalRouteGuard.logic.test.ts` (신규, 67줄)
- `src/app/api/cron/company-purge/route.ts` (수정, 169줄)
- `src/contexts/auth/useAuthState.ts` (수정, 87줄)
- `src/contexts/auth/useRouteProtection.ts` (수정, 114줄)
- `src/contexts/AuthContext.tsx` (수정, 185줄)
- `REPORT_P-8.md` (신규)

## 2. 항목별 구현 결과
1. **portalPurge.ts**: `purgePortalForCompany` 구현
   - `PortalUsers` 조회 후 uids 추출 → 1000개 청크 분할 `auth.deleteUsers(uids)` (user-not-found 무시, 기타 에러 throw)
   - 각 사용자 문서 `db.recursiveDelete(docRef)` (Private 하위 포함)
   - `PortalInvites` 및 `PortalEmailClaims` 해당 회사 문서 일괄 삭제
   - `{ portal_users, invites, email_claims }` 반환
2. **company-purge/route.ts**: `PublicApiKeys` 삭제 직후 `await purgePortalForCompany(db, getAdminAuth(), companyId)` 연동
3. **portalRouteGuard.logic.ts**: 순수 함수 구현
   - `isPortalPagePath(pathname)`
   - `isPortalApiUrl(url)`
   - `portalLoginPath(pathname)`
   - `shouldSignOutInternalSession(claims)`
4. **useAuthState.ts**: `onIdTokenChanged` 내 포털 클레임 토큰 감지 시 즉시 내부 `signOut(auth)` 후 포털 로그인 경로로 이동 (`window.location.replace`), appUser 동기화 바이패스
5. **useRouteProtection.ts**: `isPortalPagePath(pathname)` 대상 가드 제외 조기 리턴
6. **AuthContext.tsx**: `isPublicPage`에 포털 화면 포함, fetch 401 가로채기에서 `isPortalApiUrl` 바이패스, 점검 화면 렌더 조건에서 포털 화면 제외
7. **시험**:
   - `portalPurge.test.ts`: 3명(1명 user-not-found 무시) 정상 삭제 및 타사 문서 미삭제, deleteUsers 실패 시 throw 및 문서 미삭제, 1001명 2회 청크 호출 검증 통과
   - `portalRouteGuard.logic.test.ts`: 변형 경로·URL·클레임 판정 검증 통과

## 3. verify 실행 결과 (exit 0)
```
PASS view-inline guard: 0 violations found
[Modal Portal] PASS: 926 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p-8


 Test Files  19 passed (19)
      Tests  124 passed (124)
   Start at  20:37:35
   Duration  14.23s (transform 9.98s, setup 0ms, import 26.78s, tests 1.63s, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Portal Auth Points Gate] PASS (모든 검사 통과)
```

## 4. 미처리 항목
- 없음 (100% 완료)

## 5. 범위 밖 발견 사항
- 없음
