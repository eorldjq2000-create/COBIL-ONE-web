# REPORT_BRC2

## 1. 작업 1~4 항목 대비 표

| 항목 | 계획 요구사항 | 구현 내용 및 검증 |
|---|---|---|
| 1. 지점 검증 & 불변 ID 기록 | `changeBranch`, `immediateTransfer`, `requestTransfer`, `acceptTransfer`: 지점 입력을 `resolveBranchRef`로 해석. 실패 시 400(acceptTransfer는 409 `BRANCH_CHANGED`), 성공 시 Users에 `branch: ref.name`, `branch_uid: ref.uid`(본사면 null) 기록 | `transferHandlers.parts.ts`의 `resolveBranchInput` 및 각 핸들러에서 마스터 검증 적용. 없는 지점 400, accept 시 삭제된 지점 409 반환 확인 |
| 2. 발령·승인 처리 & 이력 | `immediateTransfer`, `acceptTransfer` 시 `allowed_branch_uids: []` 초기화. acceptTransfer는 transfer 문서에 `approved_at`, `approved_by_uid`, `to_branch_uid` 기록. immediateTransfer는 이력(`BranchTransfers`) 생성. requestTransfer에 `to_branch_uid` 추가 | `handleImmediateTransfer` 및 `handleAcceptTransfer`에 `allowed_branch_uids: []` 및 이력/승인 필드 저장 구현. 레거시 테스트 목 하위호환 유지 |
| 3. 권한 해제(revoke) | Users update에 `branch_uid: null`, `allowed_branch_uids: []` 추가 | `staff-update/route.ts`의 `case 'revoke'` 업데이트 시 `branch_uid: null`, `allowed_branch_uids: []` 반영 |
| 4. staffUpdateExecutor | `custom_permissions.allowedBranches` 입력 시 이름 배열 → 지점 마스터 `resolveBranchRef`로 `allowed_branch_uids` ID 배열 변환(본사 별칭 제외, 중복 제거, 최대 28개 초과 시 400, 모르는 이름 400·쓰기 0). AuditTrailLogs 맨 끝에 `branch_uid: actorBranchUid(caller)` 기록 | `staffUpdateExecutor.parts.ts`에 `resolveAllowedBranchUids` 분리 구현. 29개 입력 시 400, 모르는 지점 400·쓰기 0, 본사 별칭 제외, 감사 로그 `branch_uid` 기록 완료 |

## 2. 줄 수 전후 비교 (200줄 원칙 준수)

- `src/app/api/companies/staff-update/route.ts`: 138줄 → 146줄 (PASS)
- `src/app/api/companies/staff-update/transferHandlers.ts`: 181줄 → 168줄 (PASS)
- `src/app/api/companies/staff-update/transferHandlers.parts.ts`: 0줄 → 136줄 (신규, PASS)
- `src/app/api/hr/staff/staffUpdateExecutor.ts`: 188줄 → 192줄 (PASS)
- `src/app/api/hr/staff/staffUpdateExecutor.parts.ts`: 0줄 → 78줄 (신규, PASS)
- `src/app/api/companies/staff-update/branchChange.test.ts`: 0줄 → 172줄 (신규, PASS)
- `src/app/api/hr/staff/allowedBranches.test.ts`: 0줄 → 156줄 (신규, PASS)

## 3. 테스트 목록

### branchChange.test.ts (8/8 통과)
1. `1. changeBranch 없는지점 400·쓰기 0`
2. `2. changeBranch 본사 → branch 본사·branch_uid null`
3. `3. changeBranch B1 uid 입력 → 마스터 이름`
4. `4. immediateTransfer → Users{ branch, branch_uid, custom_permissions:{}, allowed_branch_uids:[] } + 이력 1`
5. `5. acceptTransfer 대상 지점 DELETED → 409·Users·transfer 쓰기 0`
6. `6. 정상 accept → approved_at·to_branch_uid`
7. `7. revoke → branch·branch_uid null·allowed []`
8. `8. requestTransfer → to_branch_uid 저장`

### allowedBranches.test.ts (7/7 통과)
1. `1. [강남, 없음] → 400·쓰기 0`
2. `2. [강남] → [uid]`
3. `3. 29개 → 400`
4. `4. null → []`
5. `5. 다른 회사에만 있는 이름 → 400`
6. `6. 본사 별칭 포함 → 제외`
7. `7. 감사 로그 branch_uid`

기존 테스트(`route.test.ts`, `transfer.request.test.ts`, `route.perm.test.ts`, `route.d15.test.ts` 등 전체 13개 파일) 무수정 100% 통과 유지 (총 15개 테스트 파일, 98개 테스트 전체 통과).

## 4. verify 실행 결과 (끝 10줄)

```
Test Files  15 passed (15)
     Tests  98 passed (98)
  Start at  06:28:22
  Duration  2.18s (transform 2.40s, setup 0ms, import 16.17s, tests 334ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
PASS view-inline guard: 0 violations found
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
ESLint: 0 warnings, 0 errors
```
