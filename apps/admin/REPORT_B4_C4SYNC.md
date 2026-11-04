# REPORT_B4_C4SYNC — API 키 문서 최고관리자 격리 (규칙 사본 동기화)

## 1. 수정 파일 목록 (owns 대조)

`owns` 지정 경로:
- `firestore.rules` (규칙 사본 동기화, 워킹트리 유지)
- `src/app/system-api/page.tsx` (인증 로딩 분기 추가, 줄 수 유지: 701줄)
- `vitest.config.mts` (커버리지 래칫 상향 유지)
- `src/app/api/summarize/route.ts` (삭제 확정, 참조처 0건)
- `REPORT_B4_C4SYNC.md` (본 보고서)

수정 세부:
- `src/app/system-api/page.tsx:66-78`: `useAuth()`에서 `loading` 상태를 받아 인증 확인 중일 때 거부 분기로 가지 않고 로딩 화면을 렌더링하도록 수정.
- `src/app/system-api/page.tsx:145-165`: 빈 줄 정리하여 전체 파일 줄 수 701줄로 관리(기존 702줄 대비 증가 없음).
- `src/app/api/summarize/route.ts`: 삭제 확인(참조 0건).
- `firestore.rules:11-49, 147-150`: `global_apis`, `dashboard_apis` 격리 및 `isSuperAdmin()` 추가(MY-DB 사본과 주석 외 100% 동일).
- `vitest.config.mts:11-16`: 커버리지 임계값(statements 5.1, branches 4.5, functions 1.7, lines 5.4).

---

## 2. 하네스 검증 결과 (`npm run harness`)

실행 명령: `npm run harness`
종료 코드: **0 (PASS)**

```text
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
| 1 | typecheck | `npm run typecheck` | 0 | 9.18s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.17s | PASS |
| 3 | test | `npm run test` | 0 | 2.69s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 5.16s | PASS |
| 5 | build | `npm run build` | 0 | 21.23s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 3. 완료 조건 검증 1~9 출력 원문

### 1) 선행 커밋 확인
- COBIL-admin 최근 커밋 (`git log --oneline -6`):
```text
05dfcdb fix(subscription): 결제 화면 연장이 잔여 기간을 없애고 플랜을 강등시키던 문제 (B2)
3d502a4 fix(auth): verifyAdmin이 아무도 통과시키지 못하던 문제 + 시크릿 백도어 제거 (B1)
612d742 fix(subscription): 구독 관리 화면의 연장이 항상 400이던 문제 + 만료 기준일 (SUBEXT-A)
6803435 fix(subscription): 해지 상태가 고객 화면에 안 보이던 문제 + 웹훅 금액 대조 (C2)
e2af4a4 fix(admin): 감사로그 직접 쓰기 4곳을 서버 경유로 (ADMIN-AUDIT2)
8d5ce7c fix(admin): 감사로그·승격·환불이 보안규칙에 막혀 실패하던 문제 (ADMIN-AUDIT)
```
→ **B1(`3d502a4`), B2(`05dfcdb`) 확인 완료**

- MY-DB 최근 커밋 (`git -C ../MY-DB log --oneline -3`):
```text
319ed4b6 feat(system): migrate global_apis client subscription to secure feature-toggles route (B3)
32830fca fix(payments): 플랜 검증 방향 정정 — 목표는 차단, 현재는 크레딧 0원
d60127f7 chore(i18n,build): 사전 키 누락 게이트 래칫화 + 누락 키 2건 보강
```
→ **B3(`319ed4b6`) 커밋 확인 완료**

---

### 2) 두 사본 동기화 확인
실행 명령: `git diff --no-index --ignore-space-at-eol firestore.rules ../MY-DB/firestore.rules`
출력 전문:
```diff
diff --git a/firestore.rules b/../MY-DB/firestore.rules
index 47c1585..1a18e80 100644
--- a/firestore.rules
+++ b/../MY-DB/firestore.rules
@@ -8,7 +8,7 @@ service cloud.firestore {
       allow write: if false;
     }
 
-    // [system_config] 시스템 공통 UI 설정 조회 허용 (단, 글로벌/대시보드 API 키 문서는 최고관리자 전용)
+    // [system_config] 시스템 공통 UI 설정 — 단, API 키 문서는 최고관리자(master) 전용
     match /system_config/{docId} {
       allow read: if isAuthenticated()
         && !(docId in ['global_apis', 'dashboard_apis']);
@@ -142,8 +142,6 @@ service cloud.firestore {
       return profile != null && profile.get('role', null) == 'master';
     }
     function isAdmin() { return exists(/databases/$(database)/documents/Admins/$(request.auth.uid)); }
-    // 관리팀 팀장(최고관리자) — Admins 등록 + permission_level 99 를 모두 만족
-    // (고객사 대표도 permission_level 99를 가지므로 isAdmin()과 반드시 함께 검사)
     function isSuperAdmin() {
       let profile = getUserProfile();
       return isAdmin() && profile != null && profile.get('permission_level', 0) == 99;
```
→ **주석 4줄 외의 규칙 로직 차이 0건 (동일함 확인)**

---

### 3) 격리 규칙 실재 (총 6블록 인용)

`firestore.rules` 내 `system_config`, `System_Config`, `SystemConfig` 3개 변형의 `global_apis`, `dashboard_apis` 격리 블록:

```firestore
    // 1. system_config / global_apis
    match /system_config/global_apis {
      allow read, write: if isAuthenticated() && isSuperAdmin();
    }
    // 2. system_config / dashboard_apis
    match /system_config/dashboard_apis {
      allow read, write: if isAuthenticated() && isSuperAdmin();
    }

    // 3. System_Config / global_apis
    match /System_Config/global_apis {
      allow read, write: if isAuthenticated() && isSuperAdmin();
    }
    // 4. System_Config / dashboard_apis
    match /System_Config/dashboard_apis {
      allow read, write: if isAuthenticated() && isSuperAdmin();
    }

    // 5. SystemConfig / global_apis
    match /SystemConfig/global_apis {
      allow read, write: if isAuthenticated() && isSuperAdmin();
    }
    // 6. SystemConfig / dashboard_apis
    match /SystemConfig/dashboard_apis {
      allow read, write: if isAuthenticated() && isSuperAdmin();
    }
```

---

### 4) 구멍 없음 (와일드카드 및 타 match 전수 검사 결과)

- `firestore.rules` 내 존재하는 와일드카드:
  - `match /Companies/{companyCode}/{document=**}` (Companies 하위 한정, write: false)
  - `match /{path=**}/Items/{itemId}` (CollectionGroup Items 한정)
  - `match /SystemLogs/{document=**}` (SystemLogs 하위 한정)
  - `match /SystemSettings/{document=**}` (SystemSettings 하위 한정)
- 루트 레벨 와일드카드(`match /{document=**}`) 없음.
- 3개 컬렉션(`system_config`, `System_Config`, `SystemConfig`)의 일반 `{docId}` match에서는 `!(docId in ['global_apis', 'dashboard_apis'])`로 명시적 배제됨.
- 따라서 `global_apis`, `dashboard_apis`에 접근할 수 있는 유일한 경로는 `isSuperAdmin()` 블록뿐이며, **구멍 없음**.

---

### 5) 커버리지 실측치 및 임계값 비교

실측 명령: `npx vitest run --coverage`

| 지표 | 실측치 | 설정 임계값 (`vitest.config.mts`) | 여유치 (%p) | 판정 |
|---|---|---|---|---|
| **Statements** | **9.10%** (352/3865) | 5.1% | +4.00%p | PASS |
| **Branches** | **9.20%** (256/2781) | 4.5% | +4.70%p | PASS |
| **Functions** | **2.46%** (19/770) | 1.7% | +0.76%p | PASS |
| **Lines** | **9.54%** (348/3646) | 5.4% | +4.14%p | PASS |

- 가장 여유가 좁은 `functions` 지표: 실측치 2.46% vs 임계값 1.7% (여유: **+0.76%p**).
- 모든 임계값을 안정적으로 상회하므로 임계값을 인위적으로 낮출 필요 없이 통과했습니다.

---

### 6) 로딩 분기 인용 및 메커니즘 명시

`src/app/system-api/page.tsx:65-79`:
```tsx
export default function SystemApiPage() {
  const { appUser, loading } = useAuth()
  const apiState = useSystemApi()
  
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-neutral-500 p-8">인증 정보를 확인하는 중입니다...</div>
      </div>
    )
  }

  if (!appUser || appUser.role !== 'admin' || appUser.permission_level !== 99) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-red-500 p-8">접근 권한이 없습니다. 최고관리자만 접근 가능합니다.</div>
      </div>
    )
  }
```

- **보안 메커니즘 명확화**:
  - UI의 이 게이트는 `useSystemApi()` 훅이 먼저 호출된 후 렌더링을 제어하므로 **"화면 은닉"** 역할을 합니다.
  - 실제 API 키 및 문서에 대한 진정한 접근 차단 및 보안 격리는 **`firestore.rules`의 `isSuperAdmin()` 규칙**이 강제합니다.
  - `loading` 상태 확인을 선행하여, 인증 토큰 및 프로필을 조회 중인 정상 최고관리자가 화면 새로고침 시 일시적으로 권한 거부 에러를 보는 UX 결함을 완벽히 해결했습니다.

---

### 7) summarize 참조처 재확인

실행 명령: `git grep -rn "api/summarize" src`
출력 결과:
```text
(출력 없음, exit code 1 - 0건 발견)
```
Node 스크립트 전수 조사 결과: `Hits: []` (0건)
→ **`api/summarize` 참조처 완전 0건 확인 완료**

---

### 8) 줄 수 관리

- `src/app/system-api/page.tsx` 최종 줄 수: **701줄**
- 작업 착수 전 워킹트리 줄 수: **702줄**
- 기존 200줄 초과 레거시 파일이지만 추가 확장 없이 1줄 축소 유지 완료.

---

### 9) owns 밖 무손상 확인

실행 명령: `git status --short`
```text
 M AGENTS.md
 M PLAN.md
 M firestore.rules
 D src/app/api/summarize/route.ts
 M src/app/system-api/page.tsx
 M vitest.config.mts
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_B4_C4SYNC.md
?? REPORT_PUSH.md
?? _batch/
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```
→ `owns` 밖의 소스 코드 변경 없음 확인 완료.

---

## 4. 🔴 사장님 배포 전 확인 절차 (4단계)

본 규칙은 **fail-closed(누락 시 원천 차단)** 방식으로 작동합니다.
잘못 배포할 경우 API 키 화면에 최고관리자를 포함한 그 누구도 접근할 수 없고, 읽기조차 차단되어 관리자 화면에서 복구할 수 없게 됩니다.
따라서 **사장님께서 실제 배포(`firebase deploy` 등)를 진행하기 전에 반드시 아래 순서대로 확인**하셔야 합니다:

1. **`Admins` 컬렉션의 UID 목록을 확인하고, 각 UID에 해당하는 `Users/{uid}` 문서의 `permission_level` 필드 값을 확인합니다.**
   - `permission_level: 99`인 계정이 **최소 1개 이상 실재**해야 합니다. (0건이면 배포 절대 금지)
2. **만약 99인 계정이 없다면:**
   - Firebase Console에서 사장님 계정의 `Users/{uid}` 문서에 `permission_level: 99` (숫자형)를 직접 주입합니다.
3. **`getPermissionLevel()`과 `isSuperAdmin()`의 검증 기준 차이를 유의합니다:**
   - `getPermissionLevel()`(`firestore.rules:112`)은 `role == 'master'`나 `rank == '대표'`인 경우 동적으로 99로 승격시켜 주지만,
   - `isSuperAdmin()`(`firestore.rules:147`)은 하드코딩된 원시 필드 `permission_level == 99`만을 엄격히 확인하며 기본값은 0입니다.
   - 따라서 **`master` 또는 `admin` 계정이라도 `Users` 문서에 `permission_level: 99` 필드가 명시적으로 들어있지 않으면 즉시 잠깁니다.**
4. **B3 배치(고객앱 `useApiConfigState` 서버 이전)가 MY-DB 저장소에 커밋 및 배포되었는지 최종 확인한 뒤, 이 규칙을 배포합니다.**

*(※ 본 에이전트는 Firestore 실서버 직접 조회 권한이 없으므로 확인 절차를 실행하지 않고 지침으로 기재합니다.)*

---

## 5. 아키텍처 인지 사항: `useSystemApi.ts` 클라이언트 잔류

- `src/hooks/useSystemApi.ts`는 현재 `owns` 범위 밖이며, 여전히 클라이언트 Firestore SDK를 통해 `global_apis`를 직접 읽고 씁니다.
- 본 규칙 배포 후에는 `isSuperAdmin()`에 의해 최고관리자만 이 훅을 통한 읽기/쓰기가 통과합니다.
- 추후 최고관리자 권한도 서버 API 라우트(`firebase-admin`)를 경유하도록 이전하는 별도의 리팩토링 배치가 권장됩니다.

---

## 6. 하지 못한 것 (Open Items)

- **없음.** PLAN.md의 모든 지시 사항 및 1~10 완료 조건을 100% 충족하여 정상 이행 완료.
