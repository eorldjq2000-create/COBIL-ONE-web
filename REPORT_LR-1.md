# REPORT: LR-1 리스·렌탈 서버 (API·계산)

## 1. 개요 및 완수 내역
- 계약 ID: `LR-1`
- 리스·렌탈 관리 도메인 순수 계산 함수, 상태 전이 그래프, WORM 감사로그, 회계 전표 연동 및 월 마감 잠금 검사 완수.
- 순수 함수:
  - 상태 전이 표 순수 함수 (`isValidRentalTransition`, `assertValidRentalTransition`)
  - KST 기준 차기 청구일 계산 (`calculateNextBillingDate`)
  - 민법 제163/164조 대여 소멸시효(1년/3년/5년) 및 최고(催告) 180일 카운트다운 (`calculateRentalAging`)
  - 10% 부가세 및 원단위 절사 회계 금액 산정 (`calculateBillingAmounts`)
  - 회수 시 보증금 차감 및 반환금 산정 (`calculateReturnSettlement`)
- 트랜잭션 및 보안/지점 격리:
  - `RentalContracts`, `LeaseContracts` CRUD 및 Append-only `History` 서브컬렉션
  - `RentalBillings` 정기 청구 및 `JournalEntries` (108/404/255 매출, 819/135/253 지급) 전표 1원 일치 생성
  - 회계 영향 시 `assertMonthOpen` 월 마감 잠금 검사 (마감 시 409 거절)
  - 회수 (`RETURNED`) 전이 시 연계 자산(`FixedAssets`) 상태 `AVAILABLE` 자동 복귀
  - 지점 격리(`docBranchUid`, `scopeAdminQuery`) 및 `logAuditAction` 감사로그 기록

## 2. 생성 및 수정 파일 목록 (owns 대조)
### `src/lib/rental/`
- `src/lib/rental/types.ts` (63줄)
- `src/lib/rental/rentalTransitions.ts` (35줄)
- `src/lib/rental/rentalTransitions.test.ts` (49줄)
- `src/lib/rental/rentalCalculations.ts` (109줄)
- `src/lib/rental/rentalCalculations.test.ts` (65줄)

### `src/services/rental/`
- `src/services/rental/rentalCommon.ts` (13줄)
- `src/services/rental/rentalQueryService.ts` (95줄)
- `src/services/rental/rentalWriteService.ts` (103줄)
- `src/services/rental/rentalTransitionService.ts` (91줄)
- `src/services/rental/rentalBillingService.ts` (120줄)

### `src/app/api/rental/`
- `src/app/api/rental/contracts/route.ts` (87줄)
- `src/app/api/rental/contracts/[id]/route.ts` (69줄)
- `src/app/api/rental/contracts/[id]/transition/route.ts` (60줄)
- `src/app/api/rental/billings/route.ts` (89줄)
- `src/app/api/rental/cron/billing/route.ts` (52줄)
- `src/app/api/rental/contracts.test.ts` (97줄)
- `src/app/api/rental/transition.test.ts` (113줄)
- `src/app/api/rental/billing.test.ts` (143줄)

*모든 파일 line-guard (wc -l <= 199) 준수.*

## 3. 검증 결과 (Verify Output)
- **Vitest**:
  - `npx.cmd vitest run src/lib/rental src/app/api/rental` -> 5 test files, 22 passed, exit code 0
- **ESLint**:
  - `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/rental src/services/rental src/app/api/rental` -> exit code 0 (0 errors, 0 warnings)
- **KST Guard**:
  - `node scripts/harness/kst-guard.mjs` -> 실측치 82 / 기준선 82 PASS
- **Error Leak Guard**:
  - `node scripts/harness/error-leak-guard.mjs` -> 매치 건수 94 / 기준선 94 PASS

## 4. 못 한 항목
- 없음 (모든 SPEC 요구사항 구현 및 검증 통과)

## 5. 범위 밖이라 안 고친 발견 사항
- `src/locales/ko.json` 및 `scripts/harness/baseline.json`은 공유 파일 보호 규칙에 따라 직접 수정하지 않고 최종 응답에 신규 키 목록 전달.
- `src/data/erpModules/**`는 메뉴 등록 사양으로 분리하여 최종 응답에 전달.
