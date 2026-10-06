# BR1-core 지점 격리 판정 코어 구현 진행 보고서

## 1. 테스트 내역 (vitest run src/lib/branch)
- **테스트 파일 (4개 전체 통과)**:
  - `src/lib/branch/rank.test.ts`:
    - `rankWeightOf`: 10개 직급(사원~대표) 가중치 매핑 판정 (10~100)
    - `rankWeightOf`: 이상값(null, undefined, '', 'CEO', 99 등) 가중치 0 판정
    - `isRankAtLeast`: 경계값 판정 (지점장 80 vs 이사 90, 이사 vs 이사, 대표 vs 이사 등)
    - `isRankAtLeast`: 이상값(null, undefined, 'CEO', 99) false 판정
  - `src/lib/branch/branchScope.test.ts`:
    - `normalizeBranchValue`: ' common '·'공용'·'공통' -> '공통', 빈값/공백/숫자/null -> null, ' B1 ' -> 'B1' 정규화 판정
    - `isCompanyWide`: role(master/admin), rank(대표/이사), canViewAllBranches(true 엄격), branch_uid(미지정/null/빈값/'HQ') 판정
    - `allowedBranchUids`: 기본 지점 + '공통' + allowed_branch_uids(null/숫자/공백/중복 제거) 판정
    - `canSeeDoc`: 지점 직원 B1의 switch on/off, 문서 B1/B2/'공통'/branch_uid 없음, allowed_branch_uids, participant_uids, 전사 사용자 열람 판정
    - `branchScope`: 전사 및 switch off 시 'ALL', switch on 시 allowedBranchUids 반환 판정
  - `src/lib/branch/isHqBranch.test.ts`
  - `src/lib/branch/hqLiteralGuard.test.ts`

## 2. verify 실행 결과 (끝 10줄)
```
PASS view-inline guard: 0 violations found

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-brcore

 Test Files  4 passed (4)
      Tests  85 passed (85)
   Start at  19:34:38
   Duration  1.92s (transform 216ms, setup 0ms, import 347ms, tests 1.16s, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
