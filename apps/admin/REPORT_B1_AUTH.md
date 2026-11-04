# REPORT_B1_AUTH: verifyAdmin 관리자 판정 정합 + 백도어 제거 완료 보고서

## 1. 수정 파일 및 라인 요약 (owns 대조)

- `src/lib/auth/verifyAdmin.ts` (95줄)
  - L5-10: `AdminSession.role` 타입을 `string`으로 일반화하고 DB 상의 소문자 role과 일치하도록 정리.
  - L27-38: Authorization 헤더 검증 및 Bearer 토큰 파싱 정제 (빈 Bearer 토큰 시 `AUTH_INVALID` 예외 처리).
  - L39-49 제거: `ADMIN_SESSION_SECRET` 정적 비밀키 기반의 Bearer 인증 백도어 로직 영구 삭제.
  - L44-48: 관리자 권한 판정을 `adminDb.collection('Admins').doc(decodedToken.uid).get().exists`로 일원화 (`firestore.rules:144` 와 일치).
  - L51-53: `Users` 컬렉션 조회를 이메일/역할 표시용 보조 조회로 격리 (문서 부재 시에도 관리자 잠금 차단).
  - L54-59: `decodedToken.admin === true` 클레임 의존 제거 (강등 우회 취약점 원천 차단), `role: userData?.role ?? 'admin'`.
- `.env.example` (50줄)
  - L26: `ADMIN_SESSION_SECRET=...` 설정 줄 제거 (`ADMIN_DEPLOY_SECRET` 보존).
- `src/lib/auth/verifyAdmin.test.ts` (166줄)
  - 유틸리티 및 7개 핵심 시나리오(인증 부재, 빈 토큰, Admins 존재 시 통과, Admins 부재 시 거부, Users 부재 시 잠김 방지, ADMIN_SESSION_SECRET 거부, 강등 클레임 우회 방지)를 망라한 단위 테스트 작성.

---

## 2. 완료 조건 1~10 검증 및 실제 출력 원문

### 조건 1. 백도어 제거 확인 (0건)
```powershell
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> git grep -n "ADMIN_SESSION_SECRET" -- src/lib/auth/verifyAdmin.ts .env.example
# exit code: 1 (출력 없음, 0건)
```
```powershell
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> Get-ChildItem src/lib/auth/verifyAdmin.ts, .env.example | Select-String "ADMIN_SESSION_SECRET"
# exit code: 0 (출력 없음, 0건)
```

### 조건 2. 대문자 role 판정 제거 확인 (0건)
```powershell
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> git grep -En "'ADMIN'|'MASTER'|'CEO'" -- src/lib/auth/verifyAdmin.ts
# exit code: 1 (출력 없음, 0건)
```
```powershell
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> Select-String -Path src/lib/auth/verifyAdmin.ts -Pattern "'ADMIN'|'MASTER'|'CEO'" -CaseSensitive
# exit code: 0 (출력 없음, 0건)
```

### 조건 3. Admins 기준 채택 인용
`src/lib/auth/verifyAdmin.ts:44-48`:
```ts
    // Admins 컬렉션에 uid 문서 존재 여부로 관리자 권한 판정 (firestore.rules:144 동일 기준)
    const adminDoc = await adminDb.collection('Admins').doc(decodedToken.uid).get();
    if (!adminDoc.exists) {
      throw new Error('AUTH_FORBIDDEN: User does not possess admin privileges.');
    }
```

### 조건 4. 테스트 3·4 양방향 실행 출력 (Admins 있음 통과 / 없음 거부)
```
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> npx vitest run src/lib/auth/verifyAdmin.test.ts -t "Admins/{uid}" --reporter=verbose

 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return true for identical strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return false for different strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > createErrorResponse > should create a response with error message and specified status
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 1. Authorization 헤더 없음 -> AUTH_MISSING 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 2. Bearer 뒤가 빈 문자열 -> AUTH_INVALID 던짐
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 3. Admins/{uid} 문서 있음 -> 통과 (세션 객체 반환) 4ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 4. Admins/{uid} 문서 없음 -> AUTH_FORBIDDEN 던짐 2ms
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 5. Admins 있고 Users 문서는 없음 -> 통과 (잠김 방지)
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송 -> 거부 (백도어 제거 검증)
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 7. 토큰 클레임 admin: true 인데 Admins 문서 없음 -> 거부 (강등 우회 방지)

 Test Files  1 passed (1)
      Tests  2 passed | 8 skipped (10)
   Start at  20:08:02
   Duration  549ms (transform 91ms, setup 0ms, import 252ms, tests 7ms, environment 0ms)
```

### 조건 5. 테스트 5 실행 출력 (Admins 있고 Users 없음 -> 통과, 잠김 방지)
```
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> npx vitest run src/lib/auth/verifyAdmin.test.ts -t "5. Admins 있고 Users 문서는 없음" --reporter=verbose

 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return true for identical strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return false for different strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > createErrorResponse > should create a response with error message and specified status
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 1. Authorization 헤더 없음 -> AUTH_MISSING 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 2. Bearer 뒤가 빈 문자열 -> AUTH_INVALID 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 3. Admins/{uid} 문서 있음 -> 통과 (세션 객체 반환)
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 4. Admins/{uid} 문서 없음 -> AUTH_FORBIDDEN 던짐
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 5. Admins 있고 Users 문서는 없음 -> 통과 (잠김 방지) 4ms
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송 -> 거부 (백도어 제거 검증)
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 7. 토큰 클레임 admin: true 인데 Admins 문서 없음 -> 거부 (강등 우회 방지)

 Test Files  1 passed (1)
      Tests  1 passed | 9 skipped (10)
   Start at  20:08:09
   Duration  417ms (transform 48ms, setup 0ms, import 150ms, tests 6ms, environment 0ms)
```

### 조건 6. 테스트 6 실행 출력 (ADMIN_SESSION_SECRET 값을 Bearer로 전송 시 거부, 백도어 제거)
```
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> npx vitest run src/lib/auth/verifyAdmin.test.ts -t "6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송" --reporter=verbose

 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return true for identical strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return false for different strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > createErrorResponse > should create a response with error message and specified status
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 1. Authorization 헤더 없음 -> AUTH_MISSING 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 2. Bearer 뒤가 빈 문자열 -> AUTH_INVALID 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 3. Admins/{uid} 문서 있음 -> 통과 (세션 객체 반환)
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 4. Admins/{uid} 문서 없음 -> AUTH_FORBIDDEN 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 5. Admins 있고 Users 문서는 없음 -> 통과 (잠김 방지)
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송 -> 거부 (백도어 제거 검증) 7ms
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 7. 토큰 클레임 admin: true 인데 Admins 문서 없음 -> 거부 (강등 우회 방지)

 Test Files  1 passed (1)
      Tests  1 passed | 9 skipped (10)
   Start at  20:08:15
   Duration  405ms (transform 50ms, setup 0ms, import 155ms, tests 8ms, environment 0ms)
```

### 조건 7. 테스트 7 실행 출력 (클레임만 있고 Admins 없음 거부, 강등 우회 방지)
```
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> npx vitest run src/lib/auth/verifyAdmin.test.ts -t "7. 토큰 클레임 admin: true 인데 Admins 문서 없음" --reporter=verbose

 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return true for identical strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return false for different strings
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > createErrorResponse > should create a response with error message and specified status
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 1. Authorization 헤더 없음 -> AUTH_MISSING 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 2. Bearer 뒤가 빈 문자열 -> AUTH_INVALID 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 3. Admins/{uid} 문서 있음 -> 통과 (세션 객체 반환)
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 4. Admins/{uid} 문서 없음 -> AUTH_FORBIDDEN 던짐
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 5. Admins 있고 Users 문서는 없음 -> 통과 (잠김 방지)
 ↓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송 -> 거부 (백도어 제거 검증)
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 7. 토큰 클레임 admin: true 인데 Admins 문서 없음 -> 거부 (강등 우회 방지) 4ms

 Test Files  1 passed (1)
      Tests  1 passed | 9 skipped (10)
   Start at  20:08:20
   Duration  414ms (transform 48ms, setup 0ms, import 153ms, tests 6ms, environment 0ms)
```

### 조건 8. 전체 테스트 실행 출력
```
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> npx vitest run src/lib/auth/verifyAdmin.test.ts --reporter=verbose

 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return true for identical strings 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return false for different strings 0ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > createErrorResponse > should create a response with error message and specified status 3ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 1. Authorization 헤더 없음 -> AUTH_MISSING 던짐 2ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 2. Bearer 뒤가 빈 문자열 -> AUTH_INVALID 던짐 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 3. Admins/{uid} 문서 있음 -> 통과 (세션 객체 반환) 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 4. Admins/{uid} 문서 없음 -> AUTH_FORBIDDEN 던짐 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 5. Admins 있고 Users 문서는 없음 -> 통과 (잠김 방지) 0ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송 -> 거부 (백도어 제거 검증) 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 7. 토큰 클레임 admin: true 인데 Admins 문서 없음 -> 거부 (강등 우회 방지) 0ms

 Test Files  1 passed (1)
      Tests  10 passed (10)
   Start at  20:07:34
   Duration  368ms (transform 40ms, setup 0ms, import 133ms, tests 12ms, environment 0ms)
```

### 조건 9. 줄 수 (200줄 상한 준수)
```powershell
PS C:\Users\cs376\안티그래비티\코빌원\COBIL-admin> (Get-Content src/lib/auth/verifyAdmin.ts).Length; (Get-Content src/lib/auth/verifyAdmin.test.ts).Length
95
166
```
- `src/lib/auth/verifyAdmin.ts`: 95줄 (<= 200줄 PASS)
- `src/lib/auth/verifyAdmin.test.ts`: 166줄 (<= 200줄 PASS)

### 조건 10. owns 밖 무손상 (`git status --short` 전문)
```
 M .env.example
 M AGENTS.md
 M PLAN.md
 M firestore.rules
 D src/app/api/summarize/route.ts
 M src/app/system-api/page.tsx
 M src/lib/auth/verifyAdmin.test.ts
 M src/lib/auth/verifyAdmin.ts
 M vitest.config.mts
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_PUSH.md
?? _batch/
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```
*(본 배치에서 수정한 파일은 `owns` 목록인 `src/lib/auth/verifyAdmin.ts`, `src/lib/auth/verifyAdmin.test.ts`, `.env.example`, `REPORT_B1_AUTH.md`뿐이며, 나머지 파일들은 이전 배치에서 생성된 변경사항으로 일체 건드리지 않았음)*

---

## 3. 하네스 검증 원문 (`npm run harness`)

```
> cobil-admin@1.1.4 harness
> node scripts/harness.mjs

========================================
   COBIL-admin Harness Verification    
========================================

[Running] typecheck (npm run typecheck)...
[Running] line-guard (node scripts/harness/line-guard.mjs)...
[Running] test (npm run test)...
[Running] coverage (npx vitest run --coverage)...
[Running] build (npm run build)...

========================================
             Harness Results            
========================================
최종 결과: 5/5 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 9.87s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.18s | PASS |
| 3 | test | `npm run test` | 0 | 2.88s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 5.40s | PASS |
| 5 | build | `npm run build` | 0 | 21.04s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 4. `login/page.tsx:41` 의 Admins 부트스트랩 관련 사실

`src/app/login/page.tsx:41`의 아래 코드는 브라우저(클라이언트) 환경에서 클라이언트 SDK `db`를 통해 `Admins` 컬렉션에 문서를 쓰려고 시도합니다:
```ts
await setDoc(doc(db, "Admins", userCredential.user.uid), { email: 'eorldjq2000@gmail.com', created_at: new Date() }, { merge: true });
```
그러나 `firestore.rules:188-190`의 보안 규칙은 다음과 같이 설정되어 있습니다:
```rules
match /Admins/{adminId} {
  allow read: if isAuthenticated();
  allow write: if false; // Only server admin SDK can write
}
```
따라서 클라이언트에서의 `setDoc` 쓰기는 Firestore 규칙에 의해 **항상 PERMISSION_DENIED로 실패**합니다.
(현재는 `try-catch` 블록으로 둘러싸여 `console.warn`만 출력되고 무시되는 상태이며, `Admins` 문서는 서버 Admin SDK(`api/admin/user-role` 등)를 통해서만 안전하게 생성/관리될 수 있습니다.)

---

## 5. 하지 못한 것 (미처리 항목)

- **없음.** 계획서(PLAN.md)의 모든 요구사항(B1 1~4번 및 완료 조건 1~11번)을 100% 충실히 구현 및 검증 완료하였습니다.
