# REPORT_PR.md — PR PERM-RULES

## 1. firestore.rules 4곳 변경 전/후

### 1) getUserCompanyCode() (lines 139-142)
- **변경 전**:
```javascript
    function getUserCompanyCode() {
      // 1. 토큰에 company_code claim이 있으면 DB Read 없이 즉시 반환
      // 2. 없으면 기존처럼 Users 콜렉션 1회 조회 (Fallback)
      return ('company_code' in request.auth.token) 
        ? request.auth.token.company_code 
        : (getUserProfile() == null ? null : getUserProfile().get('company_code', null));
    }
```
- **변경 후**:
```javascript
    function getUserCompanyCode() {
      // 2026-10-07 D-15: claim 은 갱신되지 않아 낡는다 — 프로필만 신뢰
      return getUserProfile() == null ? null : getUserProfile().get('company_code', null);
    }
```

### 2) PurchaseOrders read rankLevelOf (lines 553-560)
- **변경 전**:
```javascript
      match /PurchaseOrders/{docId} {
        allow read: if isAuthenticated() && belongsToCompany(companyCode) && (
          // 본사 임원(이사 7등급 / rankWeight >= 50 등)이거나
          (request.auth.token.rankWeight != null && request.auth.token.rankWeight >= 50) || 
          isMaster() || isAdmin() ||
          // 동일 지점 소속인 경우만 열람 허용 (비용 Zero 검증)
          hasBranchAccess(resource.data.get('branch_id', null))
        );
```
- **변경 후**:
```javascript
      match /PurchaseOrders/{docId} {
        allow read: if isAuthenticated() && belongsToCompany(companyCode) && (
          // 2026-10-07 D-15: claim 대신 프로필 기준 직급 판정 (차장 이상)
          rankLevelOf(getUserProfile()) >= 5 || 
          isMaster() || isAdmin() ||
          // 동일 지점 소속인 경우만 열람 허용 (비용 Zero 검증)
          hasBranchAccess(resource.data.get('branch_id', null))
        );
```

### 3) Timesheets write false (line 746)
- **변경 전**:
```javascript
      match /Timesheets/{docId} { allow read, write: if isAuthenticated() && belongsToCompany(companyCode); }
```
- **변경 후**:
```javascript
      match /Timesheets/{docId} { allow read: if isAuthenticated() && belongsToCompany(companyCode); allow write: if false; }
```

### 4) Companies/{companyCode}/Notifications write false (line 754)
- **변경 전**:
```javascript
      match /Notifications/{docId} { allow read, write: if isAuthenticated() && belongsToCompany(companyCode); }
```
- **변경 후**:
```javascript
      match /Notifications/{docId} { allow read: if isAuthenticated() && belongsToCompany(companyCode); allow write: if false; }
```

## 2. 테스트 이름 (`tests/rules/permRedesign.rules.test.ts`)
- `#64 Timesheets 클라이언트 쓰기 차단 및 읽기 허용`
  - `소속 직원 E read 허용`
  - `소속 직원 E set 거부`
  - `소속 직원 E update 거부`
- `#65 Notifications 회사 알림 쓰기 차단 및 개인 알림함 허용`
  - `소속 직원 E 회사 Notifications read 허용`
  - `소속 직원 E 회사 Notifications set 거부`
  - `소속 직원 E 본인 Users/{uid}/Notifications 읽음 처리 update 허용`
- `#66 회사 판정 프로필 기준 (낡은 token claim company_code 우회 차단)`
  - `프로필 COMP_A + 토큰 claim COMP_B: B 회사 문서 get 거부`
  - `프로필 COMP_A + 토큰 claim COMP_B: A 회사 문서 get 허용`
- `#67 PurchaseOrders 직급 판정 프로필 기준 (차장 이상 / 지점 격리)`
  - `프로필 차장(지점 다름) read 허용`
  - `프로필 대리(지점 다름) read 거부`
  - `프로필 대리 + 토큰 claim rankWeight 90 read 거부 (위조/잔존 claim 차단)`

## 3. verify 끝 15줄 (`npm run test:rules`)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-pr


 Test Files  7 passed (7)
      Tests  235 passed (235)
   Start at  16:42:09
   Duration  10.80s (transform 276ms, setup 0ms, import 2.09s, tests 53.51s, environment 1ms)

+  Script exited successfully (code 0)
i  emulators: Shutting down emulators.
i  firestore: Stopping Firestore Emulator
!  Firestore Emulator has exited upon receiving signal: SIGINT
i  hub: Stopping emulator hub
i  logging: Stopping Logging Emulator
```
