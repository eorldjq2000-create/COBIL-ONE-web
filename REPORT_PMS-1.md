# REPORT_PMS-1: 프로젝트(PMS) 서버(API·계산)

## 1. 생성/수정 파일 목록 (owns 대조)
- `src/lib/projects/projectTypes.ts` (62 lines)
- `src/lib/projects/projectStatus.ts` (43 lines)
- `src/lib/projects/projectProfitability.ts` (94 lines)
- `src/lib/projects/projectDeadline.ts` (71 lines)
- `src/lib/projects/projectSchema.ts` (61 lines)
- `src/lib/projects/projectStatus.test.ts` (61 lines)
- `src/lib/projects/projectProfitability.test.ts` (76 lines)
- `src/lib/projects/projectDeadline.test.ts` (85 lines)
- `src/services/projects/projectAudit.ts` (50 lines)
- `src/services/projects/projectCodeGenerator.ts` (41 lines)
- `src/services/projects/projectMutationService.ts` (125 lines)
- `src/services/projects/projectQueryService.ts` (126 lines)
- `src/services/projects/projectTransitionService.ts` (117 lines)
- `src/services/projects/projectService.ts` (6 lines)
- `src/app/api/projects/route.ts` (115 lines)
- `src/app/api/projects/route.test.ts` (160 lines)
- `src/app/api/projects/route.actions.test.ts` (161 lines)
- `src/app/api/projects/route.branch.test.ts` (127 lines)
- `src/app/api/projects/[id]/route.ts` (88 lines)
- `src/app/api/projects/[id]/route.test.ts` (160 lines)

*전체 파일 wc -l <= 199 준수 완료*

## 2. verify 실제 실행 출력 및 exit code
### 2.1 단위 및 통합 테스트 (`vitest run src/lib/projects src/app/api/projects`)
```text
 ✓ src/lib/projects/projectStatus.test.ts (8 tests)
 ✓ src/lib/projects/projectProfitability.test.ts (4 tests)
 ✓ src/lib/projects/projectDeadline.test.ts (9 tests)
 ✓ src/app/api/projects/[id]/route.test.ts (3 tests)
 ✓ src/app/api/projects/route.branch.test.ts (3 tests)
 ✓ src/app/api/projects/route.test.ts (3 tests)
 ✓ src/app/api/projects/route.actions.test.ts (3 tests)

Test Files  7 passed (7)
     Tests  33 passed (33)
exit code: 0
```

### 2.2 ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/projects src/services/projects src/app/api/projects
exit code: 0 (0 errors, 0 warnings)
```

### 2.3 하네스 가드 검사
- `node scripts/harness/error-leak-guard.mjs`: PASS (매치 건수 94 / 기준선 94) - exit code 0
- `node scripts/harness/kst-guard.mjs`: PASS (A=82, B=2, C=1 / 기준선 일치) - exit code 0
- `node scripts/harness/line-guard.mjs`: 모든 생성 파일 <= 199줄 준수

## 3. 핵심 구현 내용
1. **상태 전이 순수 함수 (`projectStatus.ts`)**:
   - `PLANNING` ➔ `IN_PROGRESS`, `CANCELLED`
   - `IN_PROGRESS` ➔ `ON_HOLD`, `COMPLETED`, `CANCELLED`
   - `ON_HOLD` ➔ `IN_PROGRESS`, `CANCELLED`
   - `COMPLETED`, `CANCELLED`는 종결 상태로 전이 불가
2. **손익 집계 순수 함수 (`projectProfitability.ts`)**:
   - WIREFRAME 예시(`예산 120,000,000원, 투입 82%, 손익 +14,500,000원`) 1원 단위 정확도 검증 완료
   - 수주 매출액, WBS 노무원가(공수×임률), 직접비(전표 태그) 집계 및 투입률/이익률 계산
3. **기한 계산 순수 함수 (`projectDeadline.ts`)**:
   - KST 기준 일수 차이 계산, 마일스톤 지연 및 프로젝트 종료일 D-Day 판정
4. **회계 연동 월 마감 잠금 검사**:
   - `assertMonthOpen` 연동으로 회계 마감된 월에 COMPLETED 전이 시 409 반환
5. **지점 격리 (`docBranchUid`, `branchScope`, `canSeeDoc`)**:
   - `Projects` 컬렉션의 지점 스위치 및 사용자 권한에 따른 엄격한 지점 격리 구현

## 4. 못 한 항목
- 없음 (계약 명세 100% 충족)

## 5. 범위 밖 발견 사항 / 권장 사항
- `src/data/erpModules/**` 및 `src/locales/ko.json`은 공유 파일 보호 규칙에 따라 수정하지 않았으며, PMS-2 보고서 및 최종 안내에 추가 등록 규격을 명시함.
