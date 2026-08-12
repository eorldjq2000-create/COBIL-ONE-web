# 세션쿠키 company_code 누락 버그 — 11개 라우트 통합 수정 (최우선)

## Context

`session` 쿠키(로그인 시 `POST /api/auth/session`이 Firebase `createSessionCookie()`로 발급)의 디코딩된 claims에는 `company_code`가 **절대 들어있지 않습니다.** 커스텀 클레임을 설정하는 유일한 코드(`src/app/api/hr/set-claims/route.ts`)도 `branch`/`rankWeight`만 설정하고 `company_code`/`companyCode`는 어디에도 설정한 적이 없습니다.

그런데 다음 11개 API 라우트가 `authService.verifySessionCookie(sessionCookie)`로 얻은 `decodedClaims.company_code`(또는 `decodedClaims.companyCode`)를 직접 신뢰해서 씁니다 — 항상 `undefined`입니다:

1. `src/app/api/approval/approve/route.ts` — **Bearer 토큰 폴백 없음, 항상 403 실패** (사장님이 실제로 겪은 버그)
2. `src/app/api/approval/forms/route.ts` — **Bearer 토큰 폴백 없음, 항상 400 실패**
3. `src/app/api/finance/aging/journal/route.ts`
4. `src/app/api/hr/attendance/route.ts`
5. `src/app/api/scm/purchase-orders/approve/route.ts`
6. `src/app/api/logistics/pipeline/route.ts`
7. `src/app/api/hr/payroll/route.ts`
8. `src/app/api/hr/leave/route.ts`
9. `src/app/api/portone/prepare-token-purchase/route.ts`
10. `src/app/api/sales/delete/route.ts`

(3~10번은 세션쿠키 실패 시 Bearer 토큰 폴백 로직이 있어서 클라이언트가 Bearer를 보내면 실제로는 동작했을 수 있습니다 — 하지만 세션쿠키만 있고 Bearer가 없는 상황에선 역시 깨집니다. 정확한 폴백 유무는 각 파일을 직접 확인하세요.)

`src/app/api/auth/logout/route.ts`는 `decodedClaims.uid`만 쓰고 `company_code`는 안 써서 문제없습니다 — 건드리지 마세요.

## 근본 원인

이 앱의 확립된 컨벤션은 "company_code/role/rank 등은 토큰이나 쿠키의 claims를 신뢰하지 않고 항상 Firestore `Users/{uid}` 문서에서 조회한다"입니다(`src/lib/api-auth.ts`의 `verifyUser()`가 이미 이렇게 구현되어 있고 15개 이상의 다른 라우트가 이걸 쓰고 있습니다). 위 11개 라우트만 이 컨벤션을 어기고 세션쿠키 claims를 직접 신뢰하도록 짜여 있습니다.

## 목표

### 1. `verifyUser()` 확장 — `src/lib/api-auth.ts`
현재 `verifyUser()`는 `Authorization: Bearer` 헤더 또는 `session_token` 쿠키(주의: 실제 로그인 플로우가 발급하는 쿠키 이름은 `session_token`이 아니라 `session`이고, 포맷도 raw ID 토큰이 아니라 Firebase 세션쿠키라 지금 이 폴백은 사실상 절대 안 걸립니다)만 지원합니다. 다음과 같이 확장하세요:

```typescript
export async function verifyUser(request: NextRequest) {
  try {
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) {
      return { error: 'Vercel 환경 변수에 FIREBASE_PROJECT_ID가 없습니다.', status: 401 };
    }

    let uid: string | undefined;

    // 1) Bearer ID 토큰 우선 시도
    const authHeader = request.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.split('Bearer ')[1];
      try {
        const decodedToken = await verifyFirebaseIdToken(token, projectId);
        uid = decodedToken.uid;
      } catch (e) { /* Bearer 실패 시 세션쿠키로 폴백 */ }
    }

    // 2) 세션쿠키(session) 폴백 — Firebase Session Cookie는 ID 토큰과 검증 방식이 다름(verifySessionCookie 필요)
    if (!uid) {
      const sessionCookie = request.cookies.get('session')?.value;
      if (sessionCookie) {
        try {
          const decodedClaims = await authService.verifySessionCookie(sessionCookie);
          uid = decodedClaims.uid;
        } catch (e) { /* 세션쿠키도 실패 */ }
      }
    }

    if (!uid) {
      return { error: 'Unauthorized: 유효한 인증 정보가 없습니다', status: 401 };
    }

    // company_code/role/rank 등은 항상 Firestore에서 조회 — claims를 신뢰하지 않음 (기존 로직 유지)
    const userDoc = await getAdminDb().collection('Users').doc(uid).get();
    if (!userDoc.exists) {
      return { error: 'User not found', status: 404 };
    }

    const userData = userDoc.data();
    return { uid, userData, status: 200 };
  } catch (error: any) {
    console.error('User verification error:', error);
    return { error: `Firebase 인증 에러: ${error.message || '알 수 없는 서버 에러'}`, status: 401 };
  }
}
```
`authService`(`@/services/auth.service`)와 `verifyFirebaseIdToken` import를 추가하세요. **이 함수를 이미 쓰고 있는 다른 15개 이상의 라우트는 이 변경으로 동작이 바뀌면 안 됩니다** — Bearer 토큰이 있으면 지금처럼 그대로 동작하고, 세션쿠키 폴백은 Bearer가 없을 때만 추가로 시도하는 것뿐입니다.

### 2. 10개 라우트를 `verifyUser()` 사용으로 통일
위 1~10번 라우트 각각에서, `authService.verifySessionCookie(sessionCookie)`로 직접 claims를 읽던 코드(그리고 있다면 별도의 Bearer 폴백 코드도 함께)를 **전부 제거**하고, 대신 `verifyUser(request)` 한 번 호출로 교체하세요:

```typescript
const authResult = await verifyUser(request);
if (authResult.error || !authResult.userData) {
  return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
}
const uid = authResult.uid;
const company_code = authResult.userData.company_code;
const role = authResult.userData.role;
// 필요시 const user_name = authResult.userData.user_name;
```

각 라우트마다 원래 쓰던 변수명(`companyCode` vs `company_code`, `userName` vs `user_name`)과 그 이후 로직(예: `approval/forms`의 `role !== 'master' && role !== 'admin'` 권한체크)은 최대한 그대로 유지하고, **인증/company_code 조회 부분만** 교체하세요. CSRF origin 체크처럼 세션쿠키 로직과 무관한 다른 보안 코드는 그대로 두세요.

`import { verifyUser } from '@/lib/api-auth';`를 각 파일에 추가하고, 더 이상 안 쓰는 `authService`/`verifyFirebaseIdToken` import는 정리하세요(단, 그 파일에서 다른 용도로 계속 쓰인다면 남겨두세요).

## 하지 말 것
- `src/app/api/auth/logout/route.ts`, `src/app/api/auth/session/route.ts`, `src/app/api/auth/withdraw/route.ts`는 건드리지 마세요(세션쿠키를 정상적인 용도로 쓰고 있거나 이 버그와 무관).
- 이미 `verifyUser()`를 쓰고 있는 기존 15개 이상의 라우트는 건드릴 필요 없습니다(자동으로 개선된 헬퍼의 혜택을 받습니다).
- 오늘 다른 배치(PIN/사번/매트릭스 드롭다운)는 이 배치와 무관하니 건드리지 마세요.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. `verifyUser()`가 Bearer 우선, 세션쿠키는 폴백으로만 쓰는지, 기존 15개 라우트 호출부는 시그니처 변경 없이 그대로인지 확인.
4. 10개 라우트 전부 `authService.verifySessionCookie` 직접 호출이 사라졌는지 grep으로 재확인(`decodedClaims.companyCode`, `decodedClaims.company_code` 패턴이 이 10개 파일에 더 이상 없어야 함).
5. 각 라우트의 기존 권한체크/비즈니스 로직(예: `approval/forms`의 master/admin 체크)이 그대로 보존됐는지 diff로 확인.
6. 결과 보고: 파일별로 어떻게 바뀌었는지 요약.
