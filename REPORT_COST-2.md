# REPORT_COST-2: 월 실제원가·차이분석 실행

## 1. 개요 및 계약 준수
- **계약 ID:** COST-2
- **커밋 제목:** `feat(costing): COST-2 월 실제원가·차이분석 실행(마감 후·스냅샷 불변)`
- **위험도:** high
- **목적:** 회계 월 마감 잠금 확인 후 생산지시별 실제원가 계산, 이동평균 출고단가/작업시간/간접비 전표 집계, 4대 차이분석 공식 산출 및 불변 스냅샷(`CostRuns/{YYYYMM}`) 저장

## 2. 파일 소유권 (`owns`) 변경 내역
- `src/lib/costing/inputHash.ts`: 객체 키 정렬 결정론적 직렬화 및 SHA-256 불변 입력 해시 함수
- `src/lib/costing/inputHash.test.ts`: 입력 해시 결정론 및 변경 감지 단위 테스트
- `src/lib/costing/varianceEngine.ts`: 4대 원가 차이 공식(재료 가격/수량, 노무 임률/능률, 간접비) 및 주원인 판정 순수 함수
- `src/lib/costing/varianceEngine.test.ts`: 4대 차이 공식 및 주원인 판정 단위 테스트 (6개 케이스)
- `src/services/costing/costRunService.ts`: 회계 마감 잠금 검증(`AccountingLocks`), 전표 간접비 집계, 실제원가 실행 및 스냅샷 보존
- `src/services/costing/costRunService.test.ts`: 미마감 거부(409), 정상 실행 및 스냅샷 불변성 테스트
- `src/app/api/costing/runs/route.ts`: 월별 실행 목록 조회 GET API
- `src/app/api/costing/runs/[month]/route.ts`: 특정 월 원가 실행 POST (마감 잠금 검사) 및 조회 GET API
- `src/app/api/costing/runs/route.test.ts`: 실행 목록, 미마감 시 409 거부, 정상 확정 반환 단위 테스트

## 3. 핵심 규칙 구현 내역
1. **월 마감 잠금(AccountingLocks) 선행 강제:**
   - `assertMonthIsLocked`를 통해 `Companies/{cc}/AccountingLocks/{month}` 문서의 `locked === true` 여부를 사전 확인.
   - 미마감 상태인 경우 `MonthNotLockedError`를 발생시켜 HTTP 409와 함께 `"${month} 회계 마감 후 계산할 수 있습니다."` 반환.
2. **원가 집계 및 4대 차이 분석:**
   - **재료 가격 차이:** `(실제단가 - 표준단가) × 실제수량`
   - **재료 수량 차이:** `(실제수량 - 표준수량) × 표준단가`
   - **노무 임률 차이:** `(실제임률 - 표준임률) × 실제시간`
   - **노무 능률 차이:** `(실제시간 - 표준시간) × 표준임률`
   - **제조간접비 차이:** `실제간접비 - 배부(표준)간접비`
   - **주원인 자동 판정:** 5개 차이 요소 중 절대값이 가장 큰 항목을 `주원인`으로 지정.
3. **스냅샷 불변성 및 무결성 해시:**
   - 계산에 사용된 월, 간접비, 생산지시 목록, 원가 설정을 결합하여 SHA-256 `input_hash` 생성.
   - `CostRuns/{YYYYMM}`에 `CONFIRMED` 상태로 저장되며, 재실행 시 기존 확정 스냅샷을 불변 반환.

## 4. 검증 결과 (Verification)
- `vitest run src/lib/costing src/services/costing src/app/api/costing`: 통과 (8개 파일, 27개 테스트 전체 PASS)
- `eslint --ext .ts,.tsx --max-warnings 0 src/lib/costing src/services/costing src/app/api/costing`: 통과 (경고 0건)
- `error-leak-guard.mjs`: 통과 (94/94건)
- `line-guard.mjs`: 통과 (신규 파일 전체 <= 180줄)
