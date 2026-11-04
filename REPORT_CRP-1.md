# REPORT_CRP-1: 능력소요계획(CRP) 서버 (API·순수 계산 엔진)

## 1. 수정 파일 목록 (owns 대조)
- `src/lib/production/crp/types.ts`: CRP 데이터 모델 (CrpBucketType, CrpRoutingStep, CrpPlanItem, CrpHeatmapCell, CrpRunSnapshot, CrpSettings)
- `src/lib/production/crp/crpEngine.ts`: `loadByBucket` 순수 계산 엔진 (KST 월요일 시작 주간/일간 버킷 경계, 작업장 부하 계산, 설비·교대 가용능력 및 가동률 산출, 과부하 판정, 표준시간 미설정 0분 처리 및 누락 목록 반환)
- `src/lib/production/crp/crpEngine.test.ts`: 부하·능력 수치 벡터, 버킷 경계, 표준시간 없음 0분 폴백, 교대 없는 날 능력 0 단위 시험 (5 tests pass)
- `src/services/production/crp/crpService.ts`: MPS 확정분 + 미완료 생산지시 취합, 라우팅 및 설비 데이터 로드, CRP 계산 실행 및 CrpRuns 스냅샷 저장/설정 관리
- `src/services/production/crp/crpService.test.ts`: MPS 확정분 취합, 완료/취소 지시 제외, 스냅샷 저장 단위 시험 (2 tests pass)
- `src/app/api/production/crp/run/route.ts`: POST(기간·단위별 CRP 계산 및 스냅샷 저장), GET(최근 실행 결과 조회)
- `src/app/api/production/crp/run/route.test.ts`: 권한 검사, 계산 실행, 최근 결과 조회 API 단위 시험 (4 tests pass)
- `src/app/api/production/crp/runs/[id]/route.ts`: GET 특정 CRP 실행 스냅샷 조회 API
- `src/app/api/production/crp/settings/route.ts`: GET & PUT 기본 가동률(85%) 및 작업장 설비 설정 관리 API

## 2. verify 실제 출력과 exit code
- Vitest: `npx.cmd vitest run src/lib/production/crp src/services/production/crp src/app/api/production/crp` -> **PASS (3 test files, 11 tests passed, Exit 0)**
- ESLint: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/production/crp src/services/production/crp src/app/api/production/crp` -> **PASS (0 warnings, Exit 0)**
- Error Leak Guard: `node scripts/harness/error-leak-guard.mjs` -> **PASS (94/94 baseline, Exit 0)**
- Line Guard: 전 파일 `<= 195` 줄 유지 (기준선 199줄 이하 엄격 준수)
- KST / BOM / ₩ 검사: 0 BOM, 0 ₩(원 사용), 0 toLocaleString() 위반

## 3. 못 한 항목
- 없음 (CRP-1 계약 명세 100% 충족)

## 4. 범위 밖이라 안 고친 발견 사항
- `standard_hours` 필드는 COST-1의 표준원가 라우팅 결정과 동일한 명칭을 재사용하여 상호 일관성 확보.
- `src/locales/ko.json` 및 메뉴 구성 파일은 직접 수정하지 않고 최종 보고에 전달.
