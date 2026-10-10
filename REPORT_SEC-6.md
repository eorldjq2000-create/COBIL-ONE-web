# REPORT_SEC-6: 오프라인 첨부 영구 공개 주소 제거 + 서버 서명 URL

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/storage/offlineFilePath.ts` (신규) - `OFFLINE_FILE_PATH_REGEX` 및 `parseOfflineFilePath` 파서 구현
- `src/lib/storage/offlineFilePath.test.ts` (신규) - 정규식, 경계 길이(300/301자, 64/65자, 128/129자, 200/201자), 거부 경로 및 변형 입력 테스트
- `src/app/api/storage/offline-file/route.ts` (신규) - GET 엔드포인트: verifyUser 인증, 요청자 cc 일치 검증, 5분 서명 URL 발급, Cache-Control: no-store
- `src/app/api/storage/offline-file/route.test.ts` (신규) - 10대 시나리오 엄격 검증
- `src/lib/storage/resolveOfflineFileUrl.ts` (신규) - 클라이언트 해석기(경로 → fetcher 호출, 레거시 Google Storage URL 호환)
- `src/lib/storage/resolveOfflineFileUrl.test.ts` (신규) - 단위 테스트 14종
- `src/hooks/offline-sync/flushHelpers.ts` (수정) - `getDownloadURL` 완전 제거, `objectPath` 직접 저장 및 반환
- `src/hooks/offline-sync/flushHelpers.path.test.ts` (수정) - 지정된 5개 라인 동등 수정 (expect 21개 유지)
- `src/lib/subscription/apiModuleGate.ts` (수정) - `'/api/storage': 'EXEMPT'` 1줄 추가
- `REPORT_SEC-6.md` (신규)

## 2. 거부 케이스별 서명 호출 0회 확인
- **다른 회사 경로 (cc 불일치)**: 404 NOT_FOUND 반환, `getSignedUrl` 호출 0회 (`expect(mockGetSignedUrl).toHaveBeenCalledTimes(0)`)
- **비로그인 (verifyUser 401)**: 401 반환, `getSignedUrl` 호출 0회 (`expect(mockGetSignedUrl).toHaveBeenCalledTimes(0)`)
- **사용자 company_code 누락/빈값**: 401 반환, `getSignedUrl` 호출 0회 (`expect(mockGetSignedUrl).toHaveBeenCalledTimes(0)`)
- **거부 경로 7종 (.. 탐색, %2e%2e, 절대경로, 타 컬렉션 경로, 301자 초과, 빈 path, path 쿼리 부재)**: 400 INVALID_PATH 반환, `getSignedUrl` 호출 0회 (`expect(mockGetSignedUrl).toHaveBeenCalledTimes(0)`)
- **서명 실패 (reject)**: 500 반환, 응답 본문에 내부 경로 및 에러 메시지 은닉, 영구 주소 대체 발급 0회

## 3. verify 실행 결과 (Exit Code: 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=85, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 85 (기준선 86)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-6

 Test Files  22 passed (22)
      Tests  157 passed (157)
   Start at  18:03:09
   Duration  5.90s (transform 8.46s, setup 0ms, import 18.63s, tests 493ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- Test expect 감소 검사: `test "$(git diff -U0 HEAD -- '*.test.ts' ':!src/hooks/offline-sync/flushHelpers.path.test.ts' | grep -cE '^-.*expect\(')" = 0` 통과 (0건)
- flushHelpers.path.test.ts expect 개수: `grep -c 'expect(' src/hooks/offline-sync/flushHelpers.path.test.ts` = 21 (기준 21 이상 통과)
- getDownloadURL 잔존 검사: `! grep -n "getDownloadURL" src/hooks/offline-sync/flushHelpers.ts` 통과 (0건)
- 전체 판정: PASS (Exit code 0)

## 4. 미처리 항목 및 범위 밖 발견 사항
- 없음 (모든 할 일 1~8 및 10대 시험 시나리오 완료)
- push 및 firebase deploy는 PLAN.md 지침에 따라 실행하지 않음
