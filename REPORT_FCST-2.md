# REPORT_FCST-2: 수요예측 화면 (품목별 예측·근거 그래프·MPS 초안 버튼)

## 1. 수정 파일 목록 (owns 대조)
- `src/app/[lang]/production/forecast/page.tsx`: SubscriptionGuard(moduleId="production") 탑재된 수요예측 엔터프라이즈 페이지
- `src/components/production/forecast/ForecastTable.tsx`: 품목별 3개월 예측 수량, 최적 방법 뱃지, 정확도(MAPE), 3개월 미만 데이터 부족 회색 표시, 다중 선택 체크박스
- `src/components/production/forecast/ForecastEvidenceChart.tsx`: recharts 기반 과거 12개월 실적 vs 향후 3개월 예측 비교 그래프 및 선정 모델 알고리즘 근거 카드
- `src/components/production/forecast/ForecastContainer.tsx`: 월 선택, 예측 실행, MPS 초안 만들기 연동 상태 관리 컨테이너
- `src/components/production/forecast/forecastComponents.test.ts`: ForecastTable, ForecastEvidenceChart 렌더링 및 인터랙션 단위 시험 (3 tests pass)

## 2. verify 실제 출력과 exit code
- Vitest: `npx.cmd vitest run src/components/production/forecast` -> **PASS (1 test file, 3 tests passed, Exit 0)**
- ESLint: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/components/production/forecast "src/app/[lang]/production/forecast"` -> **PASS (0 warnings, Exit 0)**
- i18n Checker: `node scripts/check_i18n.js` -> 하드코딩 한글 JSX 0건 증가, Dot 표기 누락 0건, 동적 t() 0건
- Line Guard: 전 파일 `<= 189` 줄 유지 (기준선 199줄 이하 엄격 준수)
- KST / BOM / ₩ 검사: 0 BOM, 0 ₩, 0 toLocaleString() (Intl.NumberFormat('ko-KR') 활용)

## 3. 못 한 항목
- 없음 (FCST-2 계약 명세 100% 충족)

## 4. 범위 밖이라 안 고친 발견 사항
- `src/data/erpModules/operations.ts`에 추가할 메뉴:
  - 그룹: `group.production.plan` ("생산 계획 & BOM")
  - 메뉴: `{ key: "forecast", href: "/production/forecast", label: t('수요예측') }`
- 신규 `t('...')` 문구 키 목록은 최종 보고에 통합 기재.
