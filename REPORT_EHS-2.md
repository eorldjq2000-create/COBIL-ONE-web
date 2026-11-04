# REPORT_EHS-2: 환경·산업안전 화면

## 1. 수정/생성 파일 목록 (owns 대조)
- `src/components/ehs/ehsHelpers.ts`: 금액(`원`, `Intl.NumberFormat`), KST 일자 포맷터, 위험도 및 조치상태 뱃지 스타일 헬퍼
- `src/components/ehs/ehsHelpers.test.ts`: 헬퍼 단위 테스트 (4 tests passed)
- `src/components/ehs/EhsSummaryBanner.tsx`: WIREFRAME 명세 충실 구현 요약 카드 (`위험성 평가 12건 · 대책 미완료 2 · 다음 재평가 2027-01 · 반기 점검 2026 하반기 미완료`)
- `src/components/ehs/EhsNavTabs.tsx`: 5대 탭 네비게이션 버튼 컴포넌트
- `src/components/ehs/RiskAssessmentTab.tsx`: 위험성 평가 현황 테이블 및 등록 액션
- `src/components/ehs/RiskModal.tsx`: `<ModalPortal>` 기반 위험성 평가 등록/수정 모달
- `src/components/ehs/SafetyInspectionTab.tsx`: 안전점검 체크리스트 현황 테이블
- `src/components/ehs/InspectionModal.tsx`: `<ModalPortal>` 기반 안전점검 및 동적 체크리스트 등록 모달
- `src/components/ehs/IncidentTab.tsx`: 아차사고·사고 보고 접수 및 조치 현황 테이블
- `src/components/ehs/IncidentModal.tsx`: `<ModalPortal>` 기반 사고 보고 모달
- `src/components/ehs/EhsReviewTab.tsx`: 경영책임자 반기 점검 서명 현황 및 예산 집행 테이블
- `src/components/ehs/ReviewModal.tsx`: `<ModalPortal>` 기반 반기 점검 등록 및 경영책임자 서명 확인 모달
- `src/components/ehs/EducationLinkTab.tsx`: 인사 교육(`hr/education`) 법정의무 안전보건교육 연동 안내 및 바로가기 탭
- `src/components/ehs/EhsModals.tsx`: 모달 오케스트레이션 서브 컴포넌트
- `src/components/ehs/ehsComponents.test.ts`: 컴포넌트 렌더링 검증 테스트 (7 tests passed)
- `src/app/[lang]/ehs/page.tsx`: 환경·산업안전 종합 대시보드 및 탭 전환 페이지 (167줄, <= 199줄 충족)

## 2. 검증 결과 (Exit Code 0)
- `npx.cmd vitest run src/components/ehs`: 2개 테스트 파일, 11개 테스트 ALL PASS
- `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/ehs" src/components/ehs`: 0 error, 0 warning (Exit Code 0)
- `node scripts/harness/kst-guard.mjs`: 실측치 A=82, B=2, C=1 (기준선 초과 0건 PASS, Exit Code 0)
- `node scripts/harness/modal-portal-guard.mjs`: 1246개 파일 스캔, 0 unportaled (PASS, Exit Code 0)
- 모든 .tsx 및 .ts 파일 199줄 이하 엄수 (wc -l <= 199)
- 통화 기호 `₩` 사용 0건, 전부 `원`으로 표기
- 모든 한글 텍스트 `t('...')` 정적 리터럴 래핑 및 `t(variable)` 동적 호출 배제

## 3. ERP 메뉴 등록 안내 (`src/data/erpModules/operations.ts`)
- 위치: `production` 모듈 내부 `prod-group-3` (설비 & 품질 검증) 또는 신규 그룹 `prod-group-4`
```ts
{
  key: "ehs",
  href: "/ehs",
  label: t('환경·산업안전 (중대재해처벌법)')
}
```

## 4. 못 한 항목
- 없음 (계약 명시 사항 100% 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- `src/data/erpModules/**`, `src/locales/ko.json`, `scripts/harness/baseline.json`은 공유 파일 보호 규칙에 따라 직접 수정하지 않고 최종 응답에 신규 번역 키 목록과 메뉴 등록 스펙을 제공합니다.
