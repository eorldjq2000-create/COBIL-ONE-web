# REPORT: S2 — 규칙 사본 동기화 및 rules-parity 동일성 게이트 신설

## 1. 개요 및 요약
- **목적**: `COBIL-admin`과 `MY-DB`가 공유하는 Firestore 보안 규칙(`firestore.rules`)의 권한 교차오염 패치 3곳(12줄)을 동기화하고, 향후 배포 시 규칙 드리프트를 원천 차단하는 `rules-parity` 게이트(11번째 게이트)를 신설.
- **결과**: `npm run harness` 11/11 게이트 전체 PASS (exit code: 0).

---

## 2. 수정 파일 목록 (owns 대조)
- `firestore.rules`: 162-165행, 177-188행, 638-641행 수정 (owns 범위 내)
- `scripts/harness/rules-parity.mjs`: 신규 생성 (166줄, 200줄 래칫 준수, owns 범위 내)
- `scripts/harness.mjs`: 18-20행 `rules-parity` 게이트 등록 (owns 범위 내)
- `REPORT_S2_RULESYNC.md`: 신규 생성 (owns 범위 내)

> `owns` 외 파일 수정 0건. `COBIL-admin` 저장소 파일 수정 0건.

---

## 3. 완료 조건 검증 내역 (1~10 실제 출력 원문)

### 조건 1. 🔴 동기화 완료 (차이 0줄)
```bash
diff <(sed 's|//.*||' firestore.rules | tr -d '\r' | grep -v '^[[:space:]]*$') \
     <(sed 's|//.*||' ../COBIL-admin/firestore.rules | tr -d '\r' | grep -v '^[[:space:]]*$')
```
- **실행 결과**: 출력 없음 (exit code: 0). 두 저장소 간 주석/공백 제외 코드부 완전 일치.

### 조건 2. 세 블록 변경 내용 인용
1. **`System_DLQ` (`firestore.rules:162-165`)**:
```javascript
    // 🚀 [Phase 9.0] System_DLQ (독성 큐 어드민 관제)
    match /System_DLQ/{docId} {
      allow read: if isAuthenticated() && isAdmin();
      allow write: if false; // 🔒 백엔드 Admin SDK만 작성 가능
    }
```
2. **`SystemSettings` (`firestore.rules:177-188`)**:
```javascript
    // SystemSettings Collection (Feature Flags, etc.)
    match /SystemSettings/ApiKeys {
      allow read, write: if false; // Only accessible via Firebase Admin SDK
    }
    match /SystemSettings/FeatureFlags {
      allow read: if true; // 고객앱이 비로그인에서도 읽는다
      allow write: if false;
    }
    match /SystemSettings/{docId} {
      allow read: if isAuthenticated() && isAdmin();
      allow write: if false;
    }
```
3. **`AdminLogs` (`firestore.rules:638-641`)**:
```javascript
    match /AdminLogs/{logId} {
      allow read: if isAuthenticated() && isAdmin();
      allow write: if false; // 백엔드 Admin SDK만 작성 가능
    }
```

### 조건 3. 🔴 `FeatureFlags` 공개 읽기 유지 여부
```javascript
    match /SystemSettings/FeatureFlags {
      allow read: if true; // 고객앱이 비로그인에서도 읽는다
      allow write: if false;
    }
```
- **확인**: `allow read: if true` 유지 확인. `FeatureFlagContext.tsx`가 비로그인 랜딩 페이지에서도 기능 플래그를 정상 구독할 수 있도록 보장.

### 조건 4. 재귀 와일드카드 점검
명령: `sh -c "grep -n -F '=**}' firestore.rules"`
```text
5:    match /Companies/{companyCode}/{document=**} {
52:    match /{path=**}/Items/{itemId} {
168:    match /SystemLogs/{document=**} {
```
- **판정**: `SystemSettings` 경로의 재귀 와일드카드(`{document=**}`) 제거 완료. 단일 와일드카드 `{docId}`로 대체되어 `SystemSettings/ApiKeys/하위` 우회 차단.

### 조건 5. 클레임 신뢰 제거
명령: `sh -c "grep -nE 'isClaimMaster\(\)|isClaimAdmin\(\)|auth\.token\.role' firestore.rules"`
```text
87:    function isClaimMaster() { return ('role' in request.auth.token) && request.auth.token.role == 'master'; }
88:    function isClaimAdmin() { return ('role' in request.auth.token) && request.auth.token.role == 'admin'; }
```
- **판정**: 함수 정의 2줄 외 모든 규칙 본문에서 클레임 직접 신뢰 및 호출 제거 완료 (0건).

### 조건 6. 🔴 게이트 불일치 감지 및 복구 검증 (깨뜨려서 확인)
1. **변조 시험**: `firestore.rules` 181행을 임시로 `allow read: if false;`로 변경 후 게이트 실행:
```text
$ node scripts/harness/rules-parity.mjs
[Rules Parity] FAIL: firestore.rules 두 사본의 코드부가 일치하지 않습니다 (1곳 불일치).
  - MY-DB (로컬): 514줄
  - COBIL-admin (상대): 514줄
[Rules Parity] 차이 발생 줄 목록:
  [줄 146]
    MY-DB       : allow read: if false;
    COBIL-admin : allow read: if true;
(exit code: 1)
```
2. **원복 후 재검증**: 원상 복구 후 재실행:
```text
$ node scripts/harness/rules-parity.mjs
[Rules Parity] PASS: firestore.rules 두 사본이 일치합니다. (코드부 514줄)
(exit code: 0)
```

### 조건 7. 🔴 자체 시험 (`--self-test`) 출력 전문
명령: `node scripts/harness/rules-parity.mjs --self-test`
```text
[Rules Parity Self-Test] 자체 시험 실행 시작...
  [PASS] 시험 1: 두 내용이 코드부 동일(주석만 다름) -> PASS
  [PASS] 시험 2: 한쪽 코드 한 줄이 다름 -> FAIL 감지 성공
    차이 줄 (2번째 줄):
      MY-DB       : "allow read: if true;"
      COBIL-admin : "allow read: if false;"
  [PASS] 시험 3: 상대 파일 없음 -> FAIL 확인: 상대 저장소 규칙 파일이 존재하지 않습니다: C:\Users\cs376\AppData\Local\Temp\rules-parity-test-LKC9sx\missing.rules
  [PASS] 시험 4: 빈 줄·CRLF 만 다름 -> PASS
[Rules Parity Self-Test] 전체 자체 시험 통과 (4/4 PASS)
(exit code: 0)
```

### 조건 8. 하네스 11게이트 등록 및 실행 결과
명령: `npm run harness`
```text
> my-db@1.0.0 harness
> node scripts/harness.mjs

========================================
  MY-DB 게이트 인프라 하네스 실행 시작 (병렬)
========================================

[1/11] rules-parity 완료 (PASS, 0.2s)
[2/11] api-smoke 완료 (PASS, 0.5s)
[3/11] line-guard 완료 (PASS, 1.6s)
[4/11] i18n 완료 (PASS, 2.3s)
[5/11] audit 완료 (PASS, 6.1s)
[6/11] typecheck:strict 완료 (PASS, 23.4s)
[7/11] typecheck 완료 (PASS, 24.6s)
[8/11] lint 완료 (PASS, 25.8s)
[9/11] coverage 완료 (PASS, 49.8s)
[10/11] build 완료 (PASS, 51.0s)
[11/11] secret 완료 (PASS, 53.8s)

========================================
              하네스 결과 요약           
========================================
게이트                결과      소요
----------------------------------------
lint               PASS     25.8s
typecheck          PASS     24.6s
typecheck:strict   PASS     23.4s
i18n               PASS      2.3s
line-guard         PASS      1.6s
audit              PASS      6.1s
coverage           PASS     49.8s
build              PASS     51.0s
secret             PASS     53.8s
api-smoke          PASS      0.5s
rules-parity       PASS      0.2s
----------------------------------------
11/11 통과 — PASS (총 소요시간: 53.9s)
========================================
(exit code: 0)
```

### 조건 9. 신규 스크립트 줄 수
- `scripts/harness/rules-parity.mjs`: **166줄** (200줄 이하 엄수)

### 조건 10. 작업 트리 무손상 검증
1. **MY-DB 작업 트리**:
```text
$ git status --short
 M PLAN.md
 M firestore.rules
 M scripts/harness.mjs
?? REPORT_S2_RULESYNC.md
?? scripts/harness/rules-parity.mjs
(기타 기존 uncommitted / untracked 보존)
```
2. **COBIL-admin 작업 트리**:
```text
$ git -C ../COBIL-admin status --short
 M AGENTS.md
 M PLAN.md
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
- `COBIL-admin/firestore.rules` 무변경 유지 (0 diff).

---

## 4. 보안 및 아키텍처 특이사항 명시

1. **`SystemSettings/FeatureFlags` 무인증 공개 Read 보안 주의사항**:
   - `match /SystemSettings/FeatureFlags { allow read: if true; }`로 설정되어 있어 인증 없이 전 세계 누구나 읽을 수 있습니다.
   - 이는 고객앱의 `FeatureFlagContext`가 비로그인 랜딩 페이지에서 플래그 상태를 구독해야 하기 때문입니다.
   - 따라서 **`SystemSettings/FeatureFlags` 문서 내에는 API 키, 시크릿, 내부 경로, 개인정보 등 민감값을 절대로 저장해서는 안 됩니다.** 오직 Boolean 플래그 및 공개 설정값만 관리해야 합니다.

2. **주석 제거 정규식 안전성 검증 근거**:
   - `rules-parity.mjs`에서 줄 단위로 `line.replace(/\/\/.*$/, '')`를 적용합니다.
   - 만약 문자열 리터럴 내부(예: `'https://...'` 등)에 `//`가 포함되어 있다면 문자열이 잘려 오탐이 발생할 수 있습니다.
   - 검증 결과: `MY-DB/firestore.rules` 및 `COBIL-admin/firestore.rules` 양쪽 모두 문자열 리터럴 내부에 `//` 패턴이 **0건(전무)**임을 정규식 및 PowerShell 탐색으로 확인했습니다. 따라서 단순 `//.*$` 제거 방식은 100% 안전합니다.

3. **미수행/예외 항목**:
   - 없음. PLAN.md의 모든 항목 및 게이트 검증을 완벽히 이행함.
