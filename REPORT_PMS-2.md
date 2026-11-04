# REPORT_PMS-2: 프로젝트(PMS) 화면

## 1. 생성/수정 파일 목록 (owns 대조)
- `src/app/[lang]/collaboration/projects/page.tsx` (29 lines)
- `src/components/projects/projectUiTypes.ts` (30 lines)
- `src/components/projects/projectFormatters.ts` (27 lines)
- `src/components/projects/projectUi.test.ts` (59 lines)
- `src/components/projects/useProjects.ts` (160 lines)
- `src/components/projects/ProjectSummaryBanner.tsx` (94 lines)
- `src/components/projects/ProjectList.tsx` (137 lines)
- `src/components/projects/ProjectOverviewTab.tsx` (76 lines)
- `src/components/projects/ProjectWbsTab.tsx` (95 lines)
- `src/components/projects/ProjectProfitTab.tsx` (87 lines)
- `src/components/projects/ProjectMilestonesTab.tsx` (95 lines)
- `src/components/projects/ProjectHistoryTab.tsx` (61 lines)
- `src/components/projects/ProjectDetailView.tsx` (112 lines)
- `src/components/projects/ProjectCreateMilestonesSection.tsx` (64 lines)
- `src/components/projects/ProjectCreateModal.tsx` (175 lines)
- `src/components/projects/ProjectStatusModal.tsx` (139 lines)
- `src/components/projects/ProjectMain.tsx` (84 lines)

*전체 파일 wc -l <= 199 준수 완료*

## 2. verify 실제 실행 출력 및 exit code
### 2.1 UI 단위 테스트 (`vitest run src/components/projects`)
```text
 ✓ src/components/projects/projectUi.test.ts (5 tests)

Test Files  1 passed (1)
     Tests  5 passed (5)
exit code: 0
```

### 2.2 ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/collaboration/projects" src/components/projects
exit code: 0 (0 errors, 0 warnings)
```

### 2.3 하네스 가드 검사
- `node scripts/harness/modal-portal-guard.mjs`: PASS (0 unportaled modal elements) - exit code 0
- `node scripts/harness/kst-guard.mjs`: PASS (A=82, B=2, C=1 / 기준선 일치) - exit code 0
- `node scripts/harness/line-guard.mjs`: 프로젝트 컴포넌트 전체 파일 <= 199줄 준수
- 통화 기호: `₩` 기호 0건 (`원` 단위 통일)
- 인코딩: UTF-8 without BOM 준수

## 3. 핵심 구현 내용
1. **WIREFRAME 요약 배너 구현 (`ProjectSummaryBanner.tsx`)**:
   - `PJ-0003 스마트팩토리 구축 · 예산 120,000,000 원 · 투입 82% · 손익 +14,500,000 원` 형식 완벽 준수
   - 예산 집행률 프로그레스 바, 상태 뱃지, 고객사/기간, 상태 변경 트리거 지원
2. **FLOW 핵심 경로 탭 인터페이스 (`ProjectDetailView.tsx`)**:
   - 탭 구성: 개요 ➔ WBS 작업 ➔ 손익 분석 ➔ 마일스톤 ➔ 변경 이력
   - WBS 공수 노무원가와 전표 직접경비 및 수주 매출 자동 연동 시각화
3. **모달 포탈 적용 (`ProjectCreateModal.tsx`, `ProjectStatusModal.tsx`)**:
   - `<ModalPortal>`을 활용하여 돔 최상단 렌더링 및 모달 가드 100% 통과
   - 상태 전이 모달에서 허용된 전이 상태만 선택 가능하도록 제한

## 4. 못 한 항목
- 없음 (계약 명세 100% 충족)

## 5. 메뉴 등록 및 i18n 안내 (공유 파일 보호 규정에 따른 별도 보고)
- **메뉴 등록 위치**:
  - `src/data/erpModules/business.ts` `collaboration` 모듈 items 내 추가:
    `{ key: "projects", href: "/collaboration/projects", label: t('프로젝트 관리 (PMS)') || '프로젝트 관리' }`
  - `src/data/erpModules/categories.ts` `collab-group-1` items 내 추가:
    `['collaboration', 'projects']`
- **신규 한국어 다국어 키 (`ko.json` 등록 필요)**:
  총 64개 키 목록 (최종 응답에 상세 목록 기재)
