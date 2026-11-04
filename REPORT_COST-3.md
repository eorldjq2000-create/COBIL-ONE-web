# REPORT_COST-3: 원가 화면

## 1. 개요 및 계약 준수
- **계약 ID:** COST-3
- **커밋 제목:** `feat(costing): COST-3 원가관리 화면(설정·표준원가·월 실적·엑셀)`
- **위험도:** medium
- **목적:** 원가관리 UI 화면 구현(설정 탭, 제품별 표준원가 표 및 전개 트리, 월 실적/차이분석 리포트, ExcelJS 엑셀 내보내기, 세부 차이 모달)

## 2. 파일 소유권 (`owns`) 변경 내역
- `src/lib/costing/excelExport.ts`: ExcelJS 기반 월 실적 및 차이분석 스프레드시트 생성 유틸리티
- `src/app/api/costing/runs/[month]/export/route.ts`: 월 원가 실적 엑셀 다운로드 GET API
- `src/components/costing/costFormatters.ts`: 원화 통화 및 증감 포맷터 (Intl.NumberFormat 사용으로 kst-guard 준수)
- `src/components/costing/CostingHeader.tsx`: 상단 헤더 및 3단 탭 전환 컴포넌트
- `src/components/costing/CostSettingsTab.tsx`: 시간당 임률, 간접비 계정, 배부 기준 설정 폼
- `src/components/costing/StandardCostRow.tsx`: 표준원가 단일 행 및 BOM/라우팅 세부 구성 아코디언 펼침
- `src/components/costing/StandardCostTab.tsx`: 제품별 표준원가 목록 표, 단가 미등록 경고 배너, 재계산 트리거
- `src/components/costing/VarianceDetailModal.tsx`: 생산지시별 4대 원가 차이 세부 분석 모달 (`ModalPortal` 적용)
- `src/components/costing/MonthlyActualTab.tsx`: 월 선택기, 회계 미마감 안내 배너, 차이 테이블 및 엑셀 다운로드 연동
- `src/components/costing/costingComponents.test.ts`: UI 컴포넌트 렌더링 및 원화 포맷터 단위 테스트
- `src/app/[lang]/production/costing/page.tsx`: 생산 > 원가 메인 페이지

## 3. 하네스 규격 준수 현황
- **Line Guard:** 모든 신규 파일 180줄 이하 (`MonthlyActualTab.tsx`: 180줄, `page.tsx`: 24줄 등 <= 199줄)
- **KST Guard:** `.tsx` 파일 내 `.toLocaleString()` 호출 배제, `Intl.NumberFormat('ko-KR')` 기반 포맷터 사용 (A=0건 추가)
- **Error Leak Guard:** 모든 API 라우트에서 `apiError(error)` 사용, `error.message` 직통 노출 0건
- **Modal Portal Guard:** `VarianceDetailModal` 컴포넌트 최상단에 `<ModalPortal>` 래핑 준수
- **통화 기호:** `₩` 기호 0건 (모두 `원` 표기)
- **다국어(i18n):** JSX 및 속성 내 하드코딩 한글 0건, 모든 문구 `t('...')` 정적 리터럴 호출

## 4. 오케스트레이터 반영 안내 (외부 소유 파일 병합용)

### 4.1. 메뉴 등록 (`src/data/erpModules/` 수정 권장안)
1. `src/data/erpModules/operations.ts`의 `production` 모듈 서브메뉴에 추가:
```ts
{ key: "costing", href: "/production/costing", label: t('sub.production.costing') || '원가 관리' }
```
2. `src/data/erpModules/categories.ts`의 `cat-production` 항목에 추가:
```ts
['production', 'costing']
```

### 4.2. 신규 다국어 번역 키 (`src/locales/ko.json` 병합용 55건)
```json
{
  "4대 원가 차이 분석": "4대 원가 차이 분석",
  "BOM 및 라우팅을 기반으로 산출된 제품 표준원가입니다.": "BOM 및 라우팅을 기반으로 산출된 제품 표준원가입니다.",
  "간접비": "간접비",
  "계산": "계산",
  "공정 및 노무 (Routing)": "공정 및 노무 (Routing)",
  "기계가동시간": "기계가동시간",
  "노무 능률 차이": "노무 능률 차이",
  "노무 임률 차이": "노무 임률 차이",
  "노무비": "노무비",
  "다시 계산": "다시 계산",
  "단가 확인 필요": "단가 확인 필요",
  "등록된 표준원가 데이터가 없습니다. [다시 계산]을 클릭하세요.": "등록된 표준원가 데이터가 없습니다. [다시 계산]을 클릭하세요.",
  "생산지시": "생산지시",
  "설정 저장": "설정 저장",
  "설정을 불러오는 중입니다...": "설정을 불러오는 중입니다...",
  "시간당 간접비 표준 배부율 (원/시간)": "시간당 간접비 표준 배부율 (원/시간)",
  "시간당 표준 임률 (원/시간)": "시간당 표준 임률 (원/시간)",
  "시간당 표준 임률 및 제조간접비 배부 기준을 설정합니다.": "시간당 표준 임률 및 제조간접비 배부 기준을 설정합니다.",
  "실제": "실제",
  "실제 총원가": "실제 총원가",
  "원가 계산 중 오류가 발생했습니다.": "원가 계산 중 오류가 발생했습니다.",
  "원가 관리": "원가 관리",
  "원가 기준 설정": "원가 기준 설정",
  "원가 설정 저장 중 오류가 발생했습니다.": "원가 설정 저장 중 오류가 발생했습니다.",
  "원가 설정이 저장되었습니다.": "원가 설정이 저장되었습니다.",
  "원가 차이 세부 분석": "원가 차이 세부 분석",
  "월 실적": "월 실적",
  "월 실제원가 계산 및 차이분석이 완료되었습니다.": "월 실제원가 계산 및 차이분석이 완료되었습니다.",
  "재료 가격 차이": "재료 가격 차이",
  "재료 수량 차이": "재료 수량 차이",
  "재료비": "재료비",
  "제조간접비 대상 계정코드 (쉼표 구분)": "제조간접비 대상 계정코드 (쉼표 구분)",
  "제조간접비 배부 기준": "제조간접비 배부 기준",
  "제조간접비 차이": "제조간접비 차이",
  "제품": "제품",
  "제품명": "제품명",
  "제품별 표준원가 목록": "제품별 표준원가 목록",
  "주원인": "주원인",
  "직접노무비": "직접노무비",
  "직접노무시간": "직접노무시간",
  "총 차이": "총 차이",
  "최근 단가 적용": "최근 단가 적용",
  "최대 차이 주원인": "최대 차이 주원인",
  "투입 자재 구성 (BOM)": "투입 자재 구성 (BOM)",
  "표준": "표준",
  "표준 총원가": "표준 총원가",
  "표준단가가 등록되지 않아 최근 단가 또는 0원으로 산출된 품목이 있습니다.": "표준단가가 등록되지 않아 최근 단가 또는 0원으로 산출된 품목이 있습니다.",
  "표준원가": "표준원가",
  "표준원가 목록을 불러오지 못했습니다.": "표준원가 목록을 불러오지 못했습니다.",
  "표준원가 설정, BOM 재귀 원가 계산 및 월별 실제원가 차이분석": "표준원가 설정, BOM 재귀 원가 계산 및 월별 실제원가 차이분석",
  "표준원가 재계산 중 오류가 발생했습니다.": "표준원가 재계산 중 오류가 발생했습니다.",
  "표준원가 재계산이 완료되었습니다.": "표준원가 재계산이 완료되었습니다.",
  "해당 월의 원가 실행 기록이 없습니다. [계산] 버튼을 눌러 실행하세요.": "해당 월의 원가 실행 기록이 없습니다. [계산] 버튼을 눌러 실행하세요.",
  "해당 월의 회계 마감 후 계산할 수 있습니다.": "해당 월의 회계 마감 후 계산할 수 있습니다.",
  "회계 마감이 필요합니다.": "회계 마감이 필요합니다."
}
```

## 5. 검증 결과 (Verification)
- `vitest run src/lib/costing src/services/costing src/app/api/costing src/components/costing`: 통과 (8개 파일, 27개 테스트 전체 PASS)
- `eslint --ext .ts,.tsx --max-warnings 0 src/lib/costing src/services/costing src/app/api/costing "src/app/[lang]/production/costing" src/components/costing`: 통과 (경고 0건)
- `error-leak-guard.mjs`: 통과
- `line-guard.mjs`: 통과 (전체 신규 파일 <= 180줄)
- `kst-guard.mjs`: 통과
- `modal-portal-guard.mjs`: 통과
