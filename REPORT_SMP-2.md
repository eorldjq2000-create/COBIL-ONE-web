# REPORT_SMP-2: 샘플관리 화면

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/components/samples/types.ts`: 샘플 프론트엔드 폼 및 컴포넌트 타입 정의
- `src/components/samples/SampleStatusBadge.tsx`: 요청/출고/회수/완료/종료 뱃지 컴포넌트
- `src/components/samples/SampleStatsCards.tsx`: 4개 요약 통계 카드 컴포넌트 (Intl.NumberFormat 포맷팅)
- `src/components/samples/SampleItemRow.tsx`: 품목 동적 입력 행 분리 컴포넌트 (199줄 준수)
- `src/components/samples/useSampleCreateForm.ts`: 샘플 요청 폼 상태 및 검증 커스텀 훅 (199줄 준수)
- `src/components/samples/SampleCreateModal.tsx`: 신규 샘플 요청 등록 모달 (ModalPortal 필수 적용)
- `src/components/samples/SampleHistoryTimeline.tsx`: 불변 이력 타임라인 표시 컴포넌트
- `src/components/samples/SampleDetailModal.tsx`: 샘플 상세 정보 및 상태 전이(출고 확정, 회수, 결과 확정) 모달 (ModalPortal 적용)
- `src/components/samples/SampleListTable.tsx`: 샘플 목록 테이블 및 마감 기한 초과(overdue) 표시 컴포넌트
- `src/components/samples/sampleComponents.test.ts`: 컴포넌트 로직 및 집계 함수 테스트
- `src/app/[lang]/sales/samples/page.tsx`: 샘플 관리 메인 페이지 (검색, 상태 탭 필터링, 모달 연동)

## 2. 검증(verify) 실제 출력 및 exit code
- **Vitest Tests**:
  - `npx.cmd vitest run src/lib/sales/samples src/app/api/sales/samples src/components/samples src/services/sales/samples`
  - Exit code: 0
  - Output: 6 passed (6 test files, 30 tests passed)
- **ESLint**:
  - `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/sales/samples src/services/sales/samples src/app/api/sales/samples "src/app/[lang]/sales/samples" src/components/samples`
  - Exit code: 0
  - Output: 0 warnings, 0 errors
- **Line Guard (<= 199줄)**:
  - 전 소유 파일 wc -l <= 199줄 통과 (최대 186줄: SampleDetailModal.tsx)
- **Modal Portal Guard**:
  - `node scripts/harness/modal-portal-guard.mjs`: PASS (0 unportaled modal elements)
- **KST Guard**:
  - `node scripts/harness/kst-guard.mjs`: PASS (A=82, B=2, C=1 기준선 준수)
- **Error Leak Guard**:
  - `node scripts/harness/error-leak-guard.mjs`: PASS (94/94 기준선 준수)

## 3. 미수행 항목
- 없음 (FLOW 및 WIREFRAME 요구사항 충족)

## 4. 범위 밖 발견 사항 (공유 파일 등록 요청)
### (1) 메뉴 등록 (`src/data/erpModules/business.ts`의 `sales-group-1` 또는 `sales-group-2` 내 추가)
```typescript
{ key: "samples", href: "/sales/samples", label: t('샘플 관리') }
```

### (2) 신규 `t('...')` 다국어 키 목록 (`src/locales/ko.json` 등록용)
- `"샘플 관리"`: `"샘플 관리"`
- `"샘플 요청"`: `"샘플 요청"`
