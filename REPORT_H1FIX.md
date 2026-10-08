# REPORT_H1FIX

## 1. 수정 파일 목록 (owns 대조)
- `src/app/api/companies/branch-isolation/checklist.ts` (owns 일치)
- `src/components/staff/ApproveBranchModal.tsx` (owns 일치)
- `REPORT_H1FIX.md` (owns 일치)

## 2. 작업 내용
1. `checklist.ts:61`: `bUid === 'HQ'` → `bUid === HQ_BRANCH_UID` (`@/lib/branch/branchScope` import 추가).
2. `checklist.ts:113`: `bName === '본사' || bName.toUpperCase() === 'HQ'` → `isHqBranch(bName)` (`@/lib/branch/isHqBranch` import 추가).
   - `isHqBranch.ts` 분석:
     - 빈 문자열/공백/비문자열은 `false`를 반환하여 기존 동작과 일치.
     - `'본사'`, `'HQ'`, `'hq'` 모두 `true`를 반환하여 기존 동작과 일치.
     - 추가로 `'headquarters'`, `'headquarter'`도 본사로 인식하여 전사 지점 표준 판정에 부합.
   - `checklist.ts` 200줄 래칫 유지: 내부 빈 줄 정리를 통해 총 199줄로 200줄 이하 유지.
3. `ApproveBranchModal.tsx:84`: `b.uid === "HQ"` → `b.uid === HQ_BRANCH_UID` (`@/lib/branch/branchScope` import 추가).

## 3. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-h1fix


 Test Files  4 passed (4)
      Tests  26 passed (26)
   Start at  23:43:36
   Duration  1.91s (transform 204ms, setup 0ms, import 1.76s, tests 639ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- exit code: 0
