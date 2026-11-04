# REPORT_EHS-1: 환경·산업안전 서버(API·계산)

## 1. 수정/생성 파일 목록 (owns 대조)
- `src/lib/ehs/types.ts`: EHS 도메인 인터페이스 및 타입 정의 (위험성 평가, 안전점검, 사고 보고, 경영책임자 반기 점검, 요약 지표, 이력 등)
- `src/lib/ehs/transitions.ts`: 상태 전이 표 및 유효성 검증 순수 함수 (`canTransition*`, `assertValid*Transition`, `InvalidTransitionError`)
- `src/lib/ehs/transitions.test.ts`: 상태 전이 순수 함수 단위 테스트 (8 tests passed)
- `src/lib/ehs/deadlines.ts`: KST 기준 반기 판정, 기한 초과, D-day 및 차기 재평가월 계산 순수 함수
- `src/lib/ehs/deadlines.test.ts`: 기한 및 기간 산출 단위 테스트 (5 tests passed)
- `src/lib/ehs/summary.ts`: WIREFRAME 규격에 맞춘 요약 지표 산출 순수 함수 (`위험성 평가 12건 · 대책 미완료 2 · 다음 재평가 2027-01 · 반기 점검 2026 하반기 미완료`)
- `src/lib/ehs/summary.test.ts`: 요약 지표 일치 검증 단위 테스트 (1 test passed)
- `src/lib/ehs/validation.ts`: Zod 검증 스키마 (생성/수정/서명)
- `src/lib/ehs/permissions.ts`: `ehsDenied` 권한 검증 및 `isExecutiveApprover` 경영책임자 판정 함수
- `src/lib/ehs/permissions.test.ts`: 권한 검증 단위 테스트 (3 tests passed)
- `src/lib/ehs/branchScope.ts`: 지점 격리 쿼리 스코핑 및 메모리 필터링 헬퍼
- `src/lib/ehs/branchScope.test.ts`: 지점 격리 단위 테스트 (2 tests passed)
- `src/lib/ehs/accounting.ts`: 회계 월 마감 잠금(`assertMonthOpen`) 연동 헬퍼
- `src/lib/ehs/accounting.test.ts`: 마감 월 거절 단위 테스트 (3 tests passed)
- `src/services/ehs/riskService.ts`: 위험성 평가 CRUD + Firestore 트랜잭션 + append-only 이력
- `src/services/ehs/inspectionService.ts`: 안전점검 CRUD + Firestore 트랜잭션 + 체크리스트 + append-only 이력
- `src/services/ehs/incidentService.ts`: 아차사고·사고 보고 CRUD + Firestore 트랜잭션 + append-only 이력
- `src/services/ehs/reviewService.ts`: 경영책임자 반기 점검 CRUD + 서명 트랜잭션 + 회계 월 마감 잠금 검증 + append-only 이력
- `src/app/api/ehs/summary/route.ts`: GET 요약 지표 API (KST/지점 스코프)
- `src/app/api/ehs/summary/route.test.ts`: 요약 API 테스트 (1 test passed)
- `src/app/api/ehs/risks/route.ts` & `[id]/route.ts`: 위험성 평가 API
- `src/app/api/ehs/risks/route.test.ts`: 위험성 평가 API 테스트 (4 tests passed)
- `src/app/api/ehs/inspections/route.ts` & `[id]/route.ts`: 안전점검 API
- `src/app/api/ehs/incidents/route.ts` & `[id]/route.ts`: 사고 보고 API
- `src/app/api/ehs/reviews/route.ts` & `[id]/route.ts`: 반기 점검 및 서명 API
- `src/app/api/ehs/reviews/route.test.ts`: 반기 점검 API 테스트 (2 tests passed)

## 2. 검증 결과 (Exit Code 0)
- `npx.cmd vitest run src/lib/ehs src/app/api/ehs`: 9개 테스트 파일, 29개 테스트 ALL PASS
- `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/ehs src/services/ehs src/app/api/ehs`: 0 error, 0 warning (Exit Code 0)
- `node scripts/harness/error-leak-guard.mjs`: 에러 원문 노출 매치 94건 (기준선 94건 이하 PASS, Exit Code 0)
- `node scripts/harness/kst-guard.mjs`: PASS (Exit Code 0)
- 모든 생성 파일 199줄 이하 충족 (wc -l <= 199)

## 3. 규칙·인덱스 변경 목록 (Firestore 권고안)
`Companies/{company_code}` 하위 신규 컬렉션:
1. `ehs_risk_assessments`:
   - 필드: `branch_uid` (ASC), `created_at` (DESC)
   - 인덱스: `branch_uid ASC, created_at DESC`
2. `ehs_safety_inspections`:
   - 필드: `branch_uid` (ASC), `created_at` (DESC)
   - 인덱스: `branch_uid ASC, created_at DESC`
3. `ehs_incidents`:
   - 필드: `branch_uid` (ASC), `created_at` (DESC)
   - 인덱스: `branch_uid ASC, created_at DESC`
4. `ehs_reviews`:
   - 필드: `branch_uid` (ASC), `created_at` (DESC)
   - 인덱스: `branch_uid ASC, created_at DESC`

## 4. 못 한 항목
- 없음 (계약 명시 사항 100% 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- `src/data/erpModules/**`, `src/locales/ko.json`, `scripts/harness/baseline.json`은 공용 파일 및 공유 규칙에 따라 수정하지 않고 보고서 및 응답에 명시합니다.
