# PROGRESS ALOG-A: 개인정보 접속기록 서버 코어 구현 보고

## 1. 설계와 다르게 한 곳 및 이유
- **설계와 다른 부분**: 없음. `docs/design/ACCESS_LOG_DESIGN_20261006.md` 및 `PLAN.md`의 명세를 100% 충실히 구현함.
- **린트 준수 조정**: 프로젝트 ESLint `no-restricted-syntax` (회사 코드 파라미터명 `company_code` 강제)에 따라 `writeEvent`의 첫 번째 매개변수를 `companyCode` 대신 `company_code`로 명명함.
- **BOM 검증**: 생성 및 수정한 모든 파일 UTF-8 without BOM 준수 확인.
- **200줄 제한**: 신규 및 수정된 15개 파일 모두 200줄 이하 유지 (line-guard 통과).

## 2. 질문 (Open Issues)
- 없음.

## 3. 구현 및 테스트 목록
- `src/lib/audit/accessLogScope.test.ts` (6 tests)
  - 범위 판정: 포함 경로 올바르게 판정
  - 범위 판정: 제외 경로 판정 (비개인정보, 신호 API 자체, 접두어 오인 차단)
  - DOWNLOAD 판정: download-sar 및 backups는 POST만 DOWNLOAD, GET은 API
  - requestPathname: nextUrl 및 standard Request url 지원
  - 화면 ID 및 kind 유효성 검증
  - 보존 기간 상수 730일
- `src/lib/audit/accessLogEntry.test.ts` (7 tests)
  - bucketId: 일반 및 overflow 시간대 ID 생성
  - sanitizeQuery: 민감 키 대소문자 무관 제거, keyword 보존, 200자 제한
  - extractSubjects: 포함 키 및 1단계 배열 객체 추출
  - extractSubjects: 무시 대상(2단계 중첩, 전화, 이름, 이메일, 129자, 공백 등)
  - extractSubjects: 51개 입력은 50개로 자름
  - extractSubjects: 쿼리스트링 허용 id 키 추출
  - KST 경계 검증: 14:59:59.999Z vs 15:00:00.000Z
  - buildApiEvent: undefined 제거 및 난수 nonce(i) 매번 변경 확인
- `src/lib/audit/accessLog.test.ts` (6 tests)
  - recordApiAccess: 범위 밖, company_code 없음, uid 없음 시 쓰기 0
  - recordApiAccess: 정상 시 1회 쓰기 (merge: true, Companies/{cc}/AccessLogs/{day}_{uid})
  - recordApiAccess: bodyUsed, multipart, 64KB 초과 시 본문 없이 기록
  - recordApiAccess: Firestore 오류 발생 시 throw 없음 (fail-open)
  - writeEvent: 크기 초과 오류 시 _h{HH} 문서에 overflow 기록
  - recordClientEvent: 정상 시 쓰기 1, Firestore 오류 시 rethrow
  - recordLoginIfFresh: 30초 전 LOGIN 1건, 10분 전 0건, 깨진 토큰/회사 없음 0건 (throw 없음)
- `src/lib/api-auth.accessLog.test.ts` (4 tests)
  - 통과 시 recordApiAccess 호출 및 gateResult OK
  - accessGate 거부 시: r=MFA_REQUIRED 전달 및 401 반환
  - piiMfaGate 거부 시: r=MFA_ENROLL_REQUIRED 전달
  - verifyUser 및 verifyIdentity 경유 시 각 1회만 호출 (이중 기록 없음)
- `src/app/api/auth/session/route.accessLog.test.ts` (2 tests)
  - 세션 생성 성공 시 recordLoginIfFresh 가 호출됨
  - 세션 쿠키 발급 실패 시 recordLoginIfFresh 가 호출되지 않음
- `src/app/api/audit/access/route.test.ts` (6 tests)
  - 비인증 시 401 및 쓰기 0
  - 속도 초과 시 429 및 쓰기 0
  - 유효성 검증 실패 (목록 밖 screen, count 음수, ids 51개) 시 400 및 쓰기 0
  - kind 와 screen 계열 불일치 시 400 및 쓰기 0
  - 정상 호출 시 204 반환, recordClientEvent 1회 호출, IP는 x-forwarded-for 추출
  - Firestore 실패 시 500 반환
- `src/lib/backup/exportCompanyData.accessLogs.test.ts` (2 tests)
  - EXCLUDED_COLLECTIONS 에 AccessLogs 가 포함되어 있음
  - exportCompanyData 실행 시 AccessLogs 컬렉션은 백업 대상에서 건너뜀

## 4. verify 실행 결과 끝 10줄
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-alog


 Test Files  17 passed (17)
      Tests  99 passed (99)
   Start at  19:29:32
   Duration  1.87s (transform 1.57s, setup 0ms, import 9.21s, tests 380ms, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
