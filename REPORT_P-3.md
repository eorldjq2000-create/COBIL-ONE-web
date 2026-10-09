# REPORT: P-3 — 포털 보안 기반 순수 함수

## 1. 수정/생성 파일 목록 (owns 대조)
- `src/lib/portal/password.ts` (177줄, <=200줄)
- `src/lib/portal/password.test.ts` (150줄, <=200줄)
- `src/lib/portal/inviteToken.ts` (147줄, <=200줄)
- `src/lib/portal/inviteToken.test.ts` (145줄, <=200줄)
- `src/lib/portal/portalEmail.ts` (75줄, <=200줄)
- `src/lib/portal/portalEmail.test.ts` (78줄, <=200줄)
- `src/lib/portal/portalQuery.ts` (159줄, <=200줄)
- `src/lib/portal/portalQuery.test.ts` (147줄, <=200줄)
- `src/lib/portal/portalConstants.ts` (111줄, <=200줄)
- `REPORT_P-3.md`

## 2. 항목별 구현 결과
1. **password.ts / password.test.ts**:
   - `hashPortalPassword`: scrypt 비동기 N=32768, r=8, p=3, keylen=32, maxmem=64MiB 저장 형식.
   - `verifyPortalPassword`: timingSafeEqual, 상한 초과(N>2^17, r>16, p>4 등) 연산 전 500 CRED_INVALID 거부, 하한 미만 `{ ok, needsRehash: true }`.
   - `validatePortalPassword`: NFKC 정규화 후 10~128자, 제어문자 거부, 동일문자 반복 거부, 이메일 일치 거부.
   - `fakeVerifyPortalPassword`: 부재 계정 시간차 방지용 가짜 연산.
2. **inviteToken.ts / inviteToken.test.ts**:
   - 43자 base64url 초대 토큰(= 패딩, 공백, +, / 거부).
   - 6자리 확인 코드(NFKC 정규화, 전각 허용, timingSafeEqual 검증).
   - 토큰 및 확인 코드 sha256 해시 생성.
   - `buildInviteLink`: PUBLIC_APP_URL 검사(https, 경로/쿼리/조각 없음, PORTAL_ALLOWED_HOSTS 대조), 미충족 시 500 CONFIG_PUBLIC_APP_URL.
3. **portalEmail.ts / portalEmail.test.ts**:
   - `normalizePortalEmail`: trim -> NFKC -> lowercase -> ASCII 전용 검증 -> 포맷 검증. 비ASCII(한글, 키릴 등) 400 INVALID_EMAIL 거부, 254자 초과 거부. dot/+tag 임의 제거 방지.
   - `hashPortalEmail`: sha256 16진수 해시.
4. **portalQuery.ts / portalQuery.test.ts**:
   - 범위 키 정규화(소문자, 영숫자 외 제거) 및 일치 검증(불일치 시 403 SCOPE_MISMATCH).
   - 라우트 허용 키 외 400 UNKNOWN_PARAM, 중복 허용 키 400 DUPLICATE_PARAM.
   - 쿼리 길이 2048자 초과 400 QUERY_TOO_LONG.
   - 커서 base64url 인코딩/디코딩(200자 제한, 체크섬 변조 감지).
   - 경로 ID 128자 제한 및 상위 경로(../, %2F) 403 PORTAL_FORBIDDEN 거부.
   - 날짜 범위(from, to) 역전, 366일 초과, KST 기준 미래 일자 400 거부.
5. **portalConstants.ts**:
   - 상수 및 제한값 한곳 정의.

## 3. verify 실행 결과 (exit code 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p-3


 Test Files  4 passed (4)
      Tests  37 passed (37)
   Start at  16:50:41
   Duration  921ms (transform 155ms, setup 0ms, import 257ms, tests 685ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목
- 없음 (전체 7개 항목 구현 및 검증 완료)

## 5. 범위 밖 발견 사항
- 없음
