# REPORT_PGR158-FIX1

## 1. §1 실패 확인 줄
`npx vitest run src/server/resources/domains/hr_approval_hr2.hooks.test.ts` 실행 결과:
- `FAIL src/server/resources/domains/hr_approval_hr2.hooks.test.ts > PGR158-FIX1 휴가 훅은 휴가 신청 자원에만 > 다른 자원(평가·채용 등)은 afterTransition·beforeCancel 이 없다`
- `AssertionError: expected { name: 'evaluationsResource', …(2) } to deeply equal { name: 'evaluationsResource', …(2) }` (`after: true, before: true` vs expected `false, false`)

## 2. 바꾼 줄 (파일:줄 전·후)
1. `src/server/resources/domains/hr_approval_hr2.ts`
   - 전 (:112-113): `evaluationsResource` 블록 내 `afterTransition`, `beforeCancel` 두 줄 존재
   - 후: `evaluationsResource` 블록 내 해당 두 줄 삭제 (`leaveRequestsResource` :45-46 및 import :4 유지)
2. `src/server/hr/leave/requestRules.ts`
   - 전 (:96): `reverseApprovedLeave` 첫 줄에 `await lockAttendance(client, companyId);` 위치
   - 후 (:105 다음 줄): `if (!use.rows[0]) return;` 다음, `await assertOpen(client, req.starts_on, req.ends_on);` 앞으로 `await lockAttendance(client, companyId);` 이동
3. `src/server/resources/domains/hr_approval_hr2.hooks.test.ts` (신규)

## 3. `wc -l` 세 파일
- `190 src/server/resources/domains/hr_approval_hr2.ts`
- `114 src/server/hr/leave/requestRules.ts`
- `18 src/server/resources/domains/hr_approval_hr2.hooks.test.ts`

## 4. verify 끝 15줄과 exit code
- exit code: `0`
```
 Test Files  10 passed (10)
      Tests  67 passed (67)
   Start at  03:40:53
   Duration  25.29s (transform 684ms, setup 0ms, import 4.16s, tests 19.29s, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=217 max=220
```
