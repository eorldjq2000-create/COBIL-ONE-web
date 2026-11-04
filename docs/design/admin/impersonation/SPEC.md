# F6 고객 대신 보기 — SPEC
## 1. 흐름
1) 고객앱 설정 > 지원 > "지원팀 화면 열람 허용" → `ImpersonationGrants/{grantId}` `{company_code, granted_by(uid), code_hash, expires_at(발급+24h), max_minutes(30|60|120), status:'OPEN'}`, 6자리 코드는 화면에 1회만.
2) 관리자: 회사 360 > "대신 보기" → 코드 입력 + **MFA 재확인** → 서버가 grant 검증·`USED` 로 전이 → Firebase **커스텀 토큰**(대상 = 고객사 관리자 uid 아님, 별도 가상 uid `imp:{adminUid}:{cc}`, claims `{imp:true, cc, admin:adminUid, sid, exp}`) 발급.
3) 고객앱은 `imp` claim 이면: 상단 고정 배너, 쓰기 UI 비활성, 차단 목록 경로 접근 시 차단 화면.
## 2. 서버 강제 (핵심)
- `verifyUser`(고객앱 `src/lib/api-auth.ts`)에 분기: `imp` claim 이면 **GET 외 모든 메서드 403 `IMPERSONATION_READ_ONLY`**, 차단 목록 경로(급여 원문·결제·개인정보 내보내기·MFA·권한 변경) GET 도 403. 세션 `sid` 가 `ImpersonationSessions/{sid}.status==='ACTIVE'` 아닐 때 401.
- Firestore 규칙: 클라이언트 SDK 직접 쓰기 경로가 남아 있다면 `request.auth.token.imp != true` 조건을 쓰기 규칙에 추가 — **규칙 변경 목록**(단일 원본).
- 감사: `ImpersonationSessions/{sid}/events` 에 모든 API 경로·시각 append.
## 3. API
고객앱: POST/DELETE `/api/settings/support-access`(grant 발급·취소), POST `/api/settings/support-access/end`(진행 세션 강제 종료). 관리자: POST `/api/admin/impersonation/start`, POST `…/end`, GET `…/sessions?cc=`.
## 4. 시험
쓰기 전 메서드 403, 차단 목록 GET 403, 만료·종료 후 401, 코드 재사용 불가, MFA 없으면 시작 불가, 이벤트 기록, 고객 종료 즉시 반영.
## open
가상 uid 방식이 기존 `verifyUser` 의 Users 문서 조회와 충돌하는지(구현 첫 단계 확인 — 충돌 시 대상 고객 관리자 uid + `imp` claim 방식으로 바꾸고 보고).

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
