# REPORT: PGR38-ZF — 개인정보 요청 v2 응답(PGR37-ZU3) 접수번호 및 subject_ref 보정

## 1. 사전 실패 시험 원문 (TDD Red)
`src/server/privacy/requestNo.test.ts` 작성 후 구현체(`requestNo.ts`)가 없어 발생한 실패 원문:

```
 RUN  v4.1.12 A:/lanes/pgr38-zf

 ❯ src/server/privacy/requestNo.test.ts (0 test)

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/privacy/requestNo.test.ts [ src/server/privacy/requestNo.test.ts ]
Error: Cannot find module './requestNo' imported from A:/lanes/pgr38-zf/src/server/privacy/requestNo.test.ts
 ❯ src/server/privacy/requestNo.test.ts:2:1
      1| import { describe, it, expect } from 'vitest';
      2| import { privacyRequestNo } from './requestNo';
       | ^
      3|
      4| describe('privacyRequestNo', () => {

 Test Files  1 failed (1)
      Tests  no tests
```

## 2. 작업 내역
1. **`src/server/privacy/requestNo.ts` 신규 구현**:
   - `privacyRequestNo({ id, received_at })` 함수 작성.
   - `PR-` + KST 날짜 8자리(`toKstDateString`에서 `-` 제거) + `-` + UUID 끝 8자리 대문자로 접수번호 생성.
   - UUIDv7 앞자리 대신 마지막 8자리를 사용하여 동시간대 접수번호 충돌 방지.
2. **`src/server/privacy/requestNo.test.ts` 신규 구현**:
   - (a) KST 날짜 변환 및 끝 8자리 대문자 포맷 검증.
   - (b) 앞 8자리가 동일하고 시각이 같아도 뒷자리가 다르면 서로 다른 접수번호 생성 검증.
   - (c) `received_at`이 Date 객체일 때도 동일 결과 검증.
3. **`src/app/api/v2/operations/privacy-requests/route.ts` 보정**:
   - GET/POST 응답 시 접수번호 생성을 `privacyRequestNo`로 변경.
   - `subject_ref: requestNo` 임의 생성 필드 제거 (실제 컬렉션에 없는 가상 참조값 날조 방지).
4. **`src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx` 보정**:
   - 가짜 응답에서 `subject_ref` 제거 및 `request_no`를 `PR-20261110-0000A001` 형식으로 변경.
   - UI 렌더링 검증 갱신 및 단언 수 전후 일치 유지.

## 3. 시험 expect 수 전후 비교
- `src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx`:
  - 변경 전 expect 수: 12개
  - 변경 후 expect 수: 12개 (단언 유지 및 갱신, 감소 0건)
- `src/server/privacy/requestNo.test.ts`:
  - 신규 expect 수: 4개 (3개 테스트 케이스)

## 4. 검증 결과 (`verify` 명령 전체)
- Postgres 127.0.0.1:5432 연결 확인: `TcpTestSucceeded: True`
- `npx tsc --noEmit`: exit code 0 (타입 오류 0건)
- `npx vitest run src/server/privacy`: 1 test file passed (3 tests passed)
- `npx vitest run -c vitest.ui.config.mts src/app/[lang]/settings/__tests__`: 6 test files passed (25 tests passed)
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r4_privacy_support.test.ts tests/pg/w4_z_http.test.ts`: 2 test files passed (11 tests passed)
- `node scripts/harness/modal-portal-guard.mjs`: PASS (1407 files scanned, 0 unportaled modal elements)
- `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations found)

## 5. 수정한 파일 목록 (`owns` 대조)
- `src/app/api/v2/operations/privacy-requests/route.ts` (수정)
- `src/server/privacy/requestNo.ts` (신규)
- `src/server/privacy/requestNo.test.ts` (신규)
- `src/app/[lang]/settings/__tests__/privacy_requests.ui.test.tsx` (수정)
- `REPORT_PGR38-ZF.md` (신규)

## 6. 남은 일
- 표에 접수번호를 영구 저장 열로 둘지 여부 결정 필요 (마이그레이션 대상 여부 검토).
