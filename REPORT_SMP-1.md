# REPORT_SMP-1: 샘플관리 서버(API·계산)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/sales/samples/types.ts`: 샘플 도메인 타입 정의 (SampleRequest, SampleStatus, SampleResult, SampleHistoryEntry 등)
- `src/lib/sales/samples/transitions.ts`: 샘플 상태 전이 순수 함수 (REQUESTED -> SHIPPED -> RETURNED/CLOSED)
- `src/lib/sales/samples/deadline.ts`: KST 기준 마감일(14일) 계산 및 기한 초과 판정 순수 함수
- `src/lib/sales/samples/costs.ts`: 샘플 품목별 출고 원가 집계 및 요약 메트릭 계산 함수
- `src/lib/sales/samples/validation.ts`: Zod 기반 샘플 생성 및 상태 전이 검증 스키마
- `src/lib/sales/samples/permissions.ts`: 영업 쓰기 권한(canWriteSales) 및 역할 검증 헬퍼
- `src/lib/sales/samples/transitions.test.ts`: 상태 머신 허용 전이 및 오류 전이 검증 테스트
- `src/lib/sales/samples/deadline.test.ts`: KST 기준 마감일 계산 및 기한 초과 판정 테스트
- `src/lib/sales/samples/costs.test.ts`: 샘플 원가 집계 및 상태별 메트릭 요약 테스트
- `src/services/sales/samples/sampleCreateService.ts`: SP 접두어 채번 및 샘플 요청 생성 서비스 (초기 이력 기록)
- `src/services/sales/samples/sampleTransitionService.ts`: 상태 전이 트랜잭션, 회계 월 마감 잠금 검사, 재고 무상 차감(사유: SAMPLE), 기회 단계 자동 반영(CLOSED/ACCEPTED -> PROPOSAL) 및 감사 이력 추가
- `src/services/sales/samples/sampleQueryService.ts`: 지점 격리(branchScope/readBranchSwitch) 기반 샘플 목록 및 단건 조회
- `src/services/sales/samples/sampleService.test.ts`: 서비스 레이어 단위 테스트 (재고 차감, 월 마감 거절, 기회 전이 연동, 지점 격리)
- `src/app/api/sales/samples/route.ts`: 샘플 목록 조회 (GET) 및 신규 샘플 등록 (POST)
- `src/app/api/sales/samples/[id]/route.ts`: 샘플 단건 조회 (GET) 및 상태 전이 (PATCH)
- `src/app/api/sales/samples/route.test.ts`: API 라우트 테스트 (인증, 권한, 유효성 검증, 상태 전이, 404/409 처리)

## 2. 검증(verify) 실제 출력 및 exit code
- **Vitest Unit & Route Tests**:
  - `npx.cmd vitest run src/lib/sales/samples src/services/sales/samples src/app/api/sales/samples`
  - Exit code: 0
  - Output: 5 passed (5 test files, 29 tests passed)
- **ESLint**:
  - `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/sales/samples src/services/sales/samples src/app/api/sales/samples`
  - Exit code: 0
  - Output: 0 warnings, 0 errors
- **Guards**:
  - `node scripts/harness/error-leak-guard.mjs`: PASS (94/94 기준선 준수)
  - `node scripts/harness/kst-guard.mjs`: PASS (A=82, B=2, C=1 기준선 준수)
  - `node scripts/harness/modal-portal-guard.mjs`: PASS (0 unportaled modal elements)

## 3. 미수행 항목
- 없음 (모든 SPEC 요구사항 구현 완료)

## 4. 범위 밖 발견 사항
- 기존 `src/data/erpModules/` 및 `src/locales/ko.json` 파일은 전역 규칙에 따라 직접 수정하지 않고 최종 보고서에 등록 규격을 보고합니다.

## 5. 규칙·인덱스 변경 목록
- Firestore 인덱스:
  - `Companies/{company_code}/SampleRequests`: `created_at` (descending)
