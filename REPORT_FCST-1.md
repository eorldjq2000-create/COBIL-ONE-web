# REPORT_FCST-1: 수요예측 계산·실행·MPS 초안

## 1. 수정 파일 목록 (owns 대조)
- `src/lib/forecast/types.ts`: 수요예측 인터페이스 (ForecastMethod, MonthlyDemand, ItemForecastResult, ForecastRunSnapshot)
- `src/lib/forecast/methods.ts`: 4대 예측 방법 순수 계산 함수 (MA3, WMA3 0.5/0.3/0.2, SES alpha 0.3, Seasonal Index 12개월 계절지수)
- `src/lib/forecast/backtest.ts`: 최근 6개월 롤링 백테스트 MAPE 산출 (0 실적 월 제외) 및 최적 예측 모델 자동 선택
- `src/lib/forecast/forecastEngine.ts`: 품목별 수요예측 엔진 및 스냅샷 빌더 (3개월 미만 데이터 부족 처리)
- `src/lib/forecast/forecastEngine.test.ts`: 4대 방법 수치 벡터, MAPE 0 나눗셈 방지, 데이터 부족 판정, 스냅샷 단위 시험 (7 tests pass)
- `src/services/production/forecast/forecastRunService.ts`: 수주 이력(SalesOrders, 취소 제외) KST 월별 집계 및 예측 실행 스냅샷 저장
- `src/services/production/forecast/forecastMpsService.ts`: 선택 품목을 MpsPlans에 DRAFT 상태로만 안전 생성 (자동 확정 0건 유지 원칙)
- `src/services/production/forecast/forecastService.test.ts`: 월별 수주 집계 및 DRAFT 상태 초안 생성 서비스 단위 시험 (2 tests pass)
- `src/app/api/production/forecast/run/route.ts`: POST(예측 실행 및 스냅샷 저장), GET(스냅샷 조회)
- `src/app/api/production/forecast/run/route.test.ts`: 인증·권한·실행·조회 API 단위 시험 (4 tests pass)
- `src/app/api/production/forecast/runs/[month]/route.ts`: GET 월별 스냅샷 조회 동적 라우트
- `src/app/api/production/forecast/to-mps/route.ts`: POST 선택 품목 MPS DRAFT 초안 일괄 등록 API
- `src/app/api/production/forecast/to-mps/route.test.ts`: 초안 등록 API 유효성 및 등록 건수 단위 시험 (2 tests pass)

## 2. verify 실제 출력과 exit code
- Vitest: `npx.cmd vitest run src/lib/forecast src/services/production/forecast src/app/api/production/forecast` -> **PASS (4 test files, 15 tests passed, Exit 0)**
- ESLint: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/forecast src/services/production/forecast src/app/api/production/forecast` -> **PASS (0 warnings, Exit 0)**
- Error Leak Guard: `node scripts/harness/error-leak-guard.mjs` -> **PASS (94/94 baseline, Exit 0)**
- Line Guard: 전 파일 `<= 116` 줄 유지 (기준선 199줄 이하 엄격 준수)
- KST / BOM / ₩ 검사: 0 BOM, 0 ₩(원 사용), 0 toLocaleString() 위반

## 3. 못 한 항목
- 없음 (FCST-1 계약 명세 100% 충족)

## 4. 범위 밖이라 안 고친 발견 사항
- `src/data/erpModules/**` 및 `src/locales/ko.json`은 전역 소유권 격리 규칙에 따라 직접 수정하지 않고 신규 키와 메뉴 등록 항목을 상위 에이전트에 보고.
