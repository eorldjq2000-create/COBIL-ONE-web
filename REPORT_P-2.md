# REPORT P-2 — Firestore 규칙 isInternalUser 단일 술어 및 격리 시험 R1~R24

규칙 시험 실행은 클로드 몫 (에뮬레이터 및 Java 런타임 필요).

## 1. firestore.rules 변경 표 (이전 → 이후)

| 줄 번호 | 대상 경로 / 규칙 위치 | 이전 코드 | 이후 코드 |
|---|---|---|---|
| 125-135 | 함수 정의 영역 | `function isAuthenticated() { return isSignedIn() && isActiveUser(); }` | `function isPortalToken() { return request.auth != null && ('portal' in request.auth.token); }`<br>`function isInternalUser() { return isSignedIn() && !isPortalToken(); }`<br>`function isAuthenticated() { return isInternalUser() && isActiveUser(); }` |
| 383 | `Users/{userId}` read | `allow read: if (isSignedIn() && request.auth.uid == userId) \|\| (isAuthenticated() && (` | `allow read: if (isInternalUser() && request.auth.uid == userId) \|\| (isAuthenticated() && (` |
| 401 | `Users/{uid}/fcmTokens` delete | `allow delete: if isSignedIn() && request.auth.uid == userId;` | `allow delete: if isInternalUser() && request.auth.uid == userId;` |
| 407 | `Users/{uid}/Notifications` read, delete | `allow read, delete: if isSignedIn() && request.auth.uid == userId;` | `allow read, delete: if isInternalUser() && request.auth.uid == userId;` |
| 408 | `Users/{uid}/Notifications` update | `allow update: if isSignedIn() && request.auth.uid == userId` | `allow update: if isInternalUser() && request.auth.uid == userId` |
| 410 | `Users/{uid}/Notifications` create | `allow create: if isSignedIn() && request.auth.uid == userId` | `allow create: if isInternalUser() && request.auth.uid == userId` |
| 418 | `Users/{userId}` update (dashboard_widgets, email) | `allow update: if isActiveUser() && request.auth.uid == userId` | `allow update: if isAuthenticated() && request.auth.uid == userId` |
| 906 | `DocumentLocks/{docId}/Presences/{uid}` delete | `allow delete: if isSignedIn() && uid == request.auth.uid` | `allow delete: if isInternalUser() && uid == request.auth.uid` |

## 2. 규칙 시험 작성 (tests/rules/portalIsolation.rules.test.ts)

- **설계 §7-1 및 §9 R1~R24 시험 전수 구현**:
  - **R1**: `Users/{자기}` get 거부 (`portal_user` 토큰)
  - **R2**: `Users/{자기}` update `{dashboard_widgets}` 거부
  - **R3**: `Users/{자기}/Notifications/x` create·get·update·delete 4개 동작 전면 거부
  - **R4**: `Users/{자기}/fcmTokens/t` create·delete 거부
  - **R5**: `Users/{자기}/Private/x` get 거부
  - **R6**: `DocumentLocks/C1~x/Presences/{자기}` create·delete 거부
  - **R7**: `system_config/maintenance` get 거부
  - **R8**: `public_config/x` 및 `SystemNotices/x` get 거부
  - **R9**: `SupportTickets/x` create(`uid` = 자기) 거부
  - **R10**: `PendingPayments/x` get(`uid` = 자기) 거부
  - **R11**: `Companies/C1` 하위 `SalesOrders`, `clientReceivables`, `Clients` get 및 `Clients` list 거부
  - **R12**: `Users/{다른 uid}`(이메일이 토큰 이메일과 같음) get 거부
  - **R13**: 포털 컬렉션(`PortalUsers`, `PortalUsers/Private/credential`, `PortalInvites`, `PortalEmailClaims`) get 및 write 거부
  - **R14**: `Admins/{자기}` get 거부
  - **R15**: `{portal: 'true'}` 및 `{portal: false}` 변형 토큰으로 R1, R3, R7 거부 검증
  - **R16**: 비로그인 상태로 R7, R13 거부
  - **R17~R24 내부 직원 토큰 회귀 (허용 유지)**:
    - R17: `Users/{자기}` get 및 update(`dashboard_widgets`) 허용
    - R18: `Notifications` create, get, update 허용
    - R19: `fcmTokens` create 허용
    - R20: `system_config/maintenance` get 허용
    - R21: `Companies/C1/Clients/x` get(같은 회사) 허용
    - R22: `SupportTickets` create 허용
    - R23: `Presences` create(같은 회사) 허용
    - R24: `FeatureFlags` 비로그인 get 허용

## 3. verify 실행 결과

```text
> npx tsc --noEmit -p .
(exit code 0, 0 errors)

> npx eslint --max-warnings 0 tests/rules/portalIsolation.rules.test.ts
(exit code 0, 0 warnings)

> node -e "const s=require('fs').readFileSync('firestore.rules','utf8'); if(!/function isInternalUser\(/.test(s)) process.exit(1)"
(exit code 0, isInternalUser predicate found)

All verify steps passed with exit code 0.
```

## 4. 수정한 파일 목록 (owns 대조)

- `firestore.rules` (수정됨 — owns 일치)
- `tests/rules/portalIsolation.rules.test.ts` (신규 생성 — owns 일치)
- `REPORT_P-2.md` (신규 생성 — owns 일치)

## 5. 처리하지 못한 항목
- 없음

## 6. 범위 밖이라 안 고친 발견 사항
- 없음
