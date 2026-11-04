# REPORT: ADM-F6 고객 대신 보기 (읽기 전용·동의·시간 제한)

## 1. 개요 및 구현 요약
- **계약 ID**: `ADM-F6`
- **목적**: 고객 지원 요청 시 고객사 관리자가 1회성 6자리 동의 코드를 발급하고, 관리자가 MFA 재확인 후 읽기 전용 커스텀 토큰으로 안전하게 화면을 열람할 수 있는 시스템 구축.
- **핵심 보안 강제**:
  1. **서버 강제 읽기 전용**: `verifyUser`에서 `imp` claim 감지 시 모든 non-GET/HEAD 요청에 대해 403 `IMPERSONATION_READ_ONLY` 반환.
  2. **민감 경로 차단(Blocklist)**: 급여 원문, 결제/과금, 개인정보 내보내기(/export), MFA 설정, 권한/계정 변경 경로 GET 요청에 대해 403 `IMPERSONATION_ROUTE_BLOCKED` 반환.
  3. **세션 상태 및 만료 검증**: Firestore `ImpersonationSessions/{sid}`의 활성 여부(`status === 'ACTIVE'`) 및 만료 시간(`expires_at`) 서버 검증 (만료/종료 시 401 반환).
  4. **전 경로 감사 로깅**: `ImpersonationSessions/{sid}/events` 서브컬렉션에 호출 경로(`path`), 메서드(`method`), 관리자 UID, 일시 append.
  5. **관리자 MFA 재확인**: 세션 시작 시 `isStepUpFresh` 또는 TOTP 6자리 `mfa_code` 검증 필수 강제.
  6. **비밀값 마스킹**: 감사 로그 및 응답에 전체 코드 노출 금지 (`code_last4` 4자리만 기록).

---

## 2. 파일 소유권 (`owns`) 대조 및 파일별 라인 수 검증 (<= 195 lines)
모든 생성 및 수정된 파일은 195라인 이하(`wc -l <= 195`)를 엄격히 준수합니다.

| 파일 경로 | 작업 | 라인 수 | 규칙 준수 |
|---|---|---|---|
| `src/lib/api-auth.ts` | 수정 | 192 | PASS (<= 195) |
| `src/lib/api-auth.impersonation.test.ts` | 생성 | 140 | PASS (<= 195) |
| `src/lib/impersonation/impersonationTypes.ts` | 생성 | 49 | PASS (<= 195) |
| `src/lib/impersonation/impersonationPolicy.ts` | 생성 | 36 | PASS (<= 195) |
| `src/lib/impersonation/impersonationGate.ts` | 생성 | 84 | PASS (<= 195) |
| `src/lib/impersonation/supportAccessService.ts` | 생성 | 145 | PASS (<= 195) |
| `src/lib/impersonation/supportAccessService.test.ts` | 생성 | 98 | PASS (<= 195) |
| `src/app/api/settings/support-access/route.ts` | 생성 | 88 | PASS (<= 195) |
| `src/app/api/settings/support-access/end/route.ts` | 생성 | 37 | PASS (<= 195) |
| `src/app/[lang]/settings/support-access/page.tsx` | 생성 | 188 | PASS (<= 195) |
| `src/components/layout/ImpersonationBanner.tsx` | 생성 | 73 | PASS (<= 195) |
| `apps/admin/src/lib/impersonation/impersonationTypes.ts` | 생성 | 25 | PASS (<= 195) |
| `apps/admin/src/lib/impersonation/adminImpersonationService.ts` | 생성 | 159 | PASS (<= 195) |
| `apps/admin/src/lib/impersonation/adminImpersonation.test.ts` | 생성 | 184 | PASS (<= 195) |
| `apps/admin/src/app/api/admin/impersonation/start/route.ts` | 생성 | 53 | PASS (<= 195) |
| `apps/admin/src/app/api/admin/impersonation/end/route.ts` | 생성 | 33 | PASS (<= 195) |
| `apps/admin/src/app/api/admin/impersonation/sessions/route.ts` | 생성 | 26 | PASS (<= 195) |
| `apps/admin/src/app/api/admin/impersonation/route.test.ts` | 생성 | 98 | PASS (<= 195) |
| `apps/admin/src/components/companies/CompanyImpersonationCard.tsx` | 생성 | 179 | PASS (<= 195) |

---

## 3. SPEC §open 조사 결과 (가상 UID vs 대상 고객 관리자 UID)
- **조사 내용**: SPEC에 명시된 가상 uid (`imp:{adminUid}:{cc}`) 방식이 기존 `verifyUser`의 `Users/{uid}` 조회 및 `firestore.rules`와 충돌하는지 확인.
- **분석 결과**:
  1. `src/lib/api-auth.ts`의 `fetchUserDoc(uid)`는 `Users/{uid}` 문서를 조회하며, 문서 부재 시 404 `User not found`를 반환합니다. 가상 uid를 대상 uid로 쓰면 Firestore에 사용자 문서가 존재하지 않아 모든 API 접근이 즉시 실패합니다.
  2. `firestore.rules`의 `getUserProfile()` 역시 `/Users/$(request.auth.uid)`를 조회하므로 가상 uid 사용 시 프로필 및 권한 평가가 null이 되어 정상 조회가 불가능합니다.
- **결정 및 해결**:
  - 커스텀 토큰 발급 시 대상 uid를 동의 코드를 발급한 고객사 관리자 UID(`granted_by`)로 설정하고, 커스텀 클레임에 `{ imp: true, cc: company_code, admin: adminUid, sid: sessionId, target_uid: granted_by }`를 포함하도록 설계했습니다.
  - 아울러 `src/lib/api-auth.ts`에 `decoded.target_uid` 폴백 지원을 추가하여 가상 UID 형태의 토큰이 들어오더라도 `target_uid`를 통해 실제 고객 문서를 안전하게 조회하도록 방어 로직을 이중화했습니다.

---

## 4. 검증 결과 (Targeted Vitest & ESLint)

### 1) 고객앱(Root) Vitest 검증
```text
 ✓ src/lib/impersonation/supportAccessService.test.ts (4 tests) 9ms
 ✓ src/lib/api-auth.impersonation.test.ts (6 tests) 15ms
 ✓ src/lib/api-auth.test.ts (16 tests) 17ms

 Test Files  3 passed (3)
      Tests  26 passed (26)
   Duration  382ms
```

### 2) 관리자앱(apps/admin) Vitest 검증
```text
 ✓ src/lib/impersonation/adminImpersonation.test.ts (7 tests) 9ms
 ✓ src/app/api/admin/impersonation/route.test.ts (4 tests) 10ms

 Test Files  2 passed (2)
      Tests  11 passed (11)
   Duration  371ms
```

### 3) ESLint 검증
- 모든 생성/수정 파일에 대해 ESLint 실행 완료 (에러 0, 경고 0).
- `apps/admin` 내 `companyCode` 카멜케이스 사용 0건 (`company_code` 스네이크케이스 통일 완료).
- `route.ts` 응답 내 raw `err.message` 노출 0건.

---

## 5. 고객앱 UI 다국어 번역 키 목록 (`src/locales/ko.json` 반영용)
공유 파일 무수정 원칙에 따라 `src/locales/ko.json`은 직접 수정하지 않았으며, 오케스트레이터가 반영할 수 있도록 UI 컴포넌트에서 사용된 번역 키 목록을 아래에 기술합니다:

```json
{
  "지원팀이 화면을 열람 중입니다 (읽기 전용)": "지원팀이 화면을 열람 중입니다 (읽기 전용)",
  "열람 종료": "열람 종료",
  "종료 중...": "종료 중...",
  "지원팀 화면 열람 허용": "지원팀 화면 열람 허용",
  "기술 지원이 필요한 경우 지원팀에 제한된 시간 동안 읽기 전용 화면 열람 권한을 부여합니다.": "기술 지원이 필요한 경우 지원팀에 제한된 시간 동안 읽기 전용 화면 열람 권한을 부여합니다.",
  "지원팀 열람 세션 진행 중": "지원팀 열람 세션 진행 중",
  "즉시 접속 강제 종료": "즉시 접속 강제 종료",
  "코빌 기술지원 담당자가 현재 화면을 열람 중입니다. 작업이 완료되면 즉시 종료할 수 있습니다.": "코빌 기술지원 담당자가 현재 화면을 열람 중입니다. 작업이 완료되면 즉시 종료할 수 있습니다.",
  "열람 코드 발급": "열람 코드 발급",
  "발급된 6자리 열람 코드 (1회만 표시)": "발급된 6자리 열람 코드 (1회만 표시)",
  "복사": "복사",
  "복사됨": "복사됨",
  "지원 담당자에게 이 코드를 전달해주세요. 코드는 발급 후 24시간 동안 유효합니다.": "지원 담당자에게 이 코드를 전달해주세요. 코드는 발급 후 24시간 동안 유효합니다.",
  "유효한 열람 코드가 대기 중입니다": "유효한 열람 코드가 대기 중입니다",
  "최대 열람 시간:": "최대 열람 시간:",
  "분": "분",
  "코드 취소": "코드 취소",
  "세션 유지 시간": "세션 유지 시간",
  "발급 중...": "발급 중...",
  "보안 및 개인정보 보호 안내": "보안 및 개인정보 보호 안내",
  "지원팀은 오직 읽기 전용으로만 접근 가능하며, 어떤 데이터도 수정/삭제할 수 없습니다.": "지원팀은 오직 읽기 전용으로만 접근 가능하며, 어떤 데이터도 수정/삭제할 수 없습니다.",
  "급여 내역, 결제 정보 등 민감한 개인정보는 지원팀에게 노출되지 않고 자동 차단됩니다.": "급여 내역, 결제 정보 등 민감한 개인정보는 지원팀에게 노출되지 않고 자동 차단됩니다.",
  "열람 중 발생한 모든 접근 기록은 세션 감사 로그에 영구 저장됩니다.": "열람 중 발생한 모든 접근 기록은 세션 감사 로그에 영구 저장됩니다."
}
```

---

## 6. 규칙 변경 목록 (`firestore.rules` - 단일 원본 보존)
공유 파일 무수정 원칙에 따라 `firestore.rules`는 수정하지 않았으며, 향후 보안 규칙 배포 시 추가해야 할 변경 권고 사항입니다:

1. **클라이언트 SDK 직접 쓰기 차단 헬퍼 추가**:
   ```javascript
   function isNotImpersonating() {
     return !('imp' in request.auth.token) || request.auth.token.imp != true;
   }
   ```
2. **클라이언트 쓰기가 허용된 규칙에 조건 추가**:
   - `match /Companies/{companyCode}/InventoryLists/{listId}`:
     - `allow create, update: if isNotImpersonating() && ...;`
   - `match /Companies/{companyCode}/Messenger/{messageId}`:
     - `allow create, update, delete: if isNotImpersonating() && ...;`
   - `match /Companies/{companyCode}/Meetings/{meetingId}/messages/{messageId}`:
     - `allow create, update: if isNotImpersonating() && ...;`
   - `match /Users/{userId}`:
     - `allow update: if isNotImpersonating() && ...;`
   - `match /SupportTickets/{ticketId}`:
     - `allow create: if isNotImpersonating() && ...;`
