# REPORT_ADM-F2b.md — 매출 대시보드 화면

## 1. 개요 및 계약 이행 현황
- **계약 ID**: `ADM-F2b`
- **의도**: SPEC §3 매출 대시보드 화면(`/revenue`), KPI 6장 그리드, 12개월 MRR 구성 추이 순수 CSS 차트, 모듈별 매출/구독 테이블, CSV 내보내기, 슈퍼관리자 재계산 모달.
- **상태**: 완료 (전체 단위시험 PASS, ESLint 0 warning, 에러 노출 래칫 73건 유지, KST 가드 0건 통과)

---

## 2. 생성 및 수정 파일 목록 (`owns` 대조)
`owns` 범위 내 파일만 생성하였으며, 공유 파일(`Sidebar.tsx`)은 임의 수정하지 않았습니다.

### `apps/admin/src/app/revenue/**`
- `apps/admin/src/app/revenue/page.tsx`: 매출 대시보드 페이지 (헤더, 액션 버튼, KPI 그리드, 추이 차트, 모듈 표, 재계산 모달) (91줄)

### `apps/admin/src/components/revenue/**`
- `apps/admin/src/components/revenue/formatters.ts`: 원화 포맷터(`formatWon`, '원' 단위, no ₩), 퍼센트 포맷터, 년월 포맷터 (23줄)
- `apps/admin/src/components/revenue/RevenueKpiGrid.tsx`: 상단 6대 KPI 카드 (MRR, ARR, 순증감, 이탈률, 전환율, 환불액) (102줄)
- `apps/admin/src/components/revenue/MrrTrendChart.tsx`: 12개월 MRR 구성 추이 순수 CSS 막대 차트 (유지, 신규/확장, 이탈/축소 분기 및 호버 상세) (132줄)
- `apps/admin/src/components/revenue/ModuleRevenueTable.tsx`: 모듈별 활성 고객사, MRR 기여, 당월 결제액, 비중 표 및 합계 행 (114줄)
- `apps/admin/src/components/revenue/RevenueRecalculateModal.tsx`: 슈퍼관리자 전용 재계산 다이얼로그 (사유 5자 이상 필수 입력 검증) (115줄)
- `apps/admin/src/components/revenue/revenue.test.tsx`: UI 포맷팅 및 컴포넌트 렌더링 단위시험 6건 (98줄)

### `apps/admin/src/hooks/useRevenue.ts`
- `apps/admin/src/hooks/useRevenue.ts`: 매출 데이터 조회, CSV 내보내기(`exportToCsv`), 재계산 액션 통합 훅 (151줄)

---

## 3. 검증 결과 (`verify`)
```
> npx.cmd vitest run src/components/revenue
 ✓ src/components/revenue/revenue.test.tsx (6 tests) 25ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
   Duration  365ms
Exit code: 0

> npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/app/revenue src/components/revenue src/hooks/useRevenue.ts
Exit code: 0 (No warnings)

> node scripts/harness/error-leak-guard.mjs; node scripts/harness/kst-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 73 (기준선: 73)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0
[kst-guard] 기준선: A=0, B=0, C=0
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
Exit code: 0
```

---

## 4. 가드 및 품질 규격 준수 확인
1. **줄 수 제한**: 모든 생성/수정 파일 `<= 199`줄 엄수 (`wc -l <= 199` 최대 168줄).
2. **UTF-8 BOM 및 통화 기호**: BOM 바이트 0건, 모든 통화 표기는 `₩` 대신 `원` 적용.
3. **KST 가드**: 모든 날짜/시간 포맷은 `timeZone: 'Asia/Seoul'` 및 숫자 전용 `Intl.NumberFormat` 적용 (위반 0건).
4. **에러 원문 노출 방지**: route.ts 내 `error.message` 접근 0건 (에러 래칫 73건 유지).
5. **차트 라이브러리 추가 금지**: 순수 CSS 기반 반응형 스택/막대 차트 구현으로 의존성 추가 없이 SSR/Hydration 이슈 원천 방지.

---

## 5. `Sidebar.tsx` 메뉴 항목 제안 (오케스트레이터 반영용)
공유 파일 직접 수정을 피하기 위해 `apps/admin/src/components/Sidebar.tsx`의 네비게이션 섹션에 추가할 항목을 보고합니다:
```tsx
// lucide-react import 에 TrendingUp 추가
<NavItem href="/revenue" icon={TrendingUp} pathname={pathname} onClose={onClose} label="매출 대시보드" />
```
권장 위치: `Sidebar.tsx` 117행 `<NavItem href="/sales" ... label="매출 통계 차트" />` 바로 다음 행.

---

## 6. 미수행 항목 및 규칙 변경 목록
- **미수행 항목**: 없음
- **규칙 변경 목록**: 없음
