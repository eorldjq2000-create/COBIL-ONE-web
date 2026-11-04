# REPORT_COST-1: 원가 설정·표준원가 계산

## 1. 개요 및 계약 준수
- **계약 ID:** COST-1
- **커밋 제목:** `feat(costing): COST-1 원가 설정·제품 표준원가 계산(BOM 재귀·순환 감지·버전 저장)`
- **위험도:** medium
- **목적:** 제품별 표준원가 산출(BOM 재귀·순환 감지·반제품 포함), 원가 기준 설정 API 및 제품 표준원가 버전 저장

## 2. 파일 소유권 (`owns`) 변경 내역
- `src/lib/costing/types.ts`: 원가 설정, 표준원가, 차이분석 인터페이스 정의
- `src/lib/costing/standardCostTypes.ts`: BOM/재고/라우팅 마스터 입력 인터페이스 및 가격 해석/순환참조 에러
- `src/lib/costing/standardCostEngine.ts`: BOM 재귀 탐색, 반제품 순환 참조 감지, 표준 재료비·노무비·간접비 산출
- `src/lib/costing/standardCostEngine.test.ts`: 단일품목, 반제품 다단계 BOM, 순환 참조 감지, 단가 폴백 테스트
- `src/services/costing/costSettingsService.ts`: 원가 설정(`CostSettings`) 조회 및 저장 (감사로그 연동)
- `src/services/costing/standardCostService.ts`: BOM/품목/라우팅 마스터 로드 및 표준원가 재계산·버전 저장
- `src/app/api/costing/settings/route.ts`: 원가 설정 조회(GET) 및 수정(PUT) API
- `src/app/api/costing/settings/route.test.ts`: 설정 API 인가 및 수정 테스트
- `src/app/api/costing/standard/route.ts`: 전체 제품 표준원가 목록 조회 GET API
- `src/app/api/costing/standard/[id]/route.ts`: 특정 제품 표준원가 세부 조회 GET API
- `src/app/api/costing/standard/recalc/route.ts`: 전체 제품 표준원가 일괄 재계산 POST API
- `src/app/api/costing/standard/route.test.ts`: 표준원가 조회 및 재계산 API 테스트

## 3. 입력 출처 조사 및 오픈 이슈 (`open`)
- **조사 결과:** 기존 품목 마스터(`Items`)에는 표준단가(`standard_cost`/`standard_price`) 필드가 정규 필드로 별도 입력 UI에 없었으며, 라우팅(`Production_Routings`)에도 표준시간(`standard_hours`) 필드가 기본 0 또는 미지정 상태였습니다.
- **처리 방식:**
  1. 품목에 `standard_cost` 또는 `standard_price`가 있으면 우선 사용
  2. 미존재 시 최근 이동평균단가/원가(`moving_average_cost` / `cost_price` / `price`)를 최근 입고 단가 대용으로 자동 폴백(`is_fallback: true`)
  3. 모든 단가가 없으면 0원 및 `has_missing_price: true`, `missing_price_count`로 집계하여 화면에 "단가 확인 필요" 배지로 경고
  4. 라우팅 표준시간 미지정 시 0시간으로 처리
- **오픈 이슈 (open):** 품목 마스터 관리 화면 및 라우팅 등록 화면에 "표준단가(원)" 및 "표준공수(시간)" 전용 입력 폼을 추가하는 작업은 향후 마스터 데이터 개편 시 별도 진행 권장.

## 4. 검증 결과 (Verification)
- `vitest run src/lib/costing src/services/costing src/app/api/costing`: 통과 (8개 파일, 27개 테스트 전체 PASS)
- `eslint --ext .ts,.tsx --max-warnings 0 src/lib/costing src/services/costing src/app/api/costing`: 통과 (경고 0건)
- `error-leak-guard.mjs`: 통과 (94/94건)
- `line-guard.mjs`: 통과 (신규 파일 전체 <= 180줄)
- `kst-guard.mjs`: 통과 (신규 파일 위반 0건)
- `modal-portal-guard.mjs`: 통과 (위반 0건)
