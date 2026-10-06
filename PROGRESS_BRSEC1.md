# PROGRESS_BRSEC1

## 변경 요약
- syncExecutor.ts: stripClientBranchFields 추가, CREATE/UPDATE/SET 저장 시 branch_uid·branch_id·branchCode 제거(원본 불변).
- src/lib/branch/branchName.ts: validateBranchName(예약어·길이·금지문자).
- branchActionHandlers.ts: 이름 검증 400, 중복 409·없음 404(BranchApiError), 삭제 전 소속 직원 409, 초대 코드 crypto.randomInt 8자·충돌 5회 재발급 후 503.
- route.ts: BranchApiError 를 상태코드로 변환(4xx apiError, 503 고정 문구).
- 새 테스트: branchName.test.ts, syncExecutor.branchFields.test.ts, branchSec.test.ts.

## 바꾼 기존 테스트 (owns 밖 예외)
- src/app/api/companies/branches/route.test.ts: mock 의 where 가 체이닝(.where().limit())을 지원하도록 확장(delete 의 직원 조회용). 기존 단언·기대 상태코드 변경 없음.

## verify 끝 10줄
view-inline PASS 0 / error-leak PASS 94(기준 94) / tsc OK / vitest 10 files 61 tests passed / line-guard PASS 28(기준 28) / eslint --max-warnings 0 OK / exit 0