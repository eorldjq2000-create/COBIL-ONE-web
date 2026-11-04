# REPORT_BANK-1: 은행 거래내역 자동수집 서버 (팝빌 기본·CODEF 대안)

## 1. 수정 파일 목록 (owns 대조)
- `src/lib/codef/codefOrganizations.ts` (은행 기관 코드 및 명칭 표 추가)
- `src/lib/codef/codefConsent.ts` (동의 문구 버전 `2026-11-04` 승급, 은행 거래내역 추가)
- `src/lib/codef/codefConnectionStore.ts` (`kind: 'CARD'|'BANK'` 지원 및 하위 호환)
- `src/lib/codef/codefConnectionStore.test.ts` (기존 kind 없는 문서 호환성 및 은행 계정 분리 시험)
- `src/lib/codef/codefConfig.ts` (`isBankCodefEnabledFor` 기능 플래그 함수 추가)
- `src/lib/codef/codefBankMapper.ts` (CODEF 거래내역 정규화 매퍼 -> `bankRowNormalize` 입력 형태)
- `src/lib/codef/codefBankMapper.test.ts` (엑셀 업로드와 100% 동일 지문 해시 중복 1건 검증 시험)
- `src/lib/bank/providers/types.ts` (`BankCollectProvider` 인터페이스 및 표준 타입)
- `src/lib/bank/providers/mockBankProvider.ts` (모의 공급자 구현)
- `src/lib/bank/providers/popbillBankProvider.ts` (기본 팝빌 계좌조회 공급자 구현)
- `src/lib/bank/providers/codefBankProvider.ts` (대안 CODEF 공급자 구현)
- `src/lib/bank/providers/bankProviderFactory.ts` (환경·키 검증 및 공급자 팩토리)
- `src/lib/bank/providers/bankProvider.test.ts` (공급자별 동작 및 키 누락 409 검증)
- `src/app/api/finance/bank/auto/connection/route.ts` (은행 연결 상태 조회, 계좌 추가, 연결 해제)
- `src/app/api/finance/bank/auto/accounts/route.ts` (수집 계좌 선택 및 기존 내부 계좌 매핑)
- `src/app/api/finance/bank/auto/sync/route.ts` (최대 92일 동기화, 정규화, 중복 방지 저장)
- `src/app/api/finance/bank/auto/route.test.ts` (API 92일 초과 400, 키 없음 409, 비밀번호 미저장 검증)
- `src/app/api/finance/bank/accounts/route.ts` (계좌 목록 조회 시 `auto` 및 `codef` 매핑 필드 노출)

## 2. verify 실제 출력과 exit code
- Vitest: `npx.cmd vitest run src/lib/codef src/lib/bank src/app/api/finance/bank` -> **PASS (24 test files, 184 tests passed, Exit 0)**
- ESLint: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/codef src/lib/bank src/app/api/finance/bank` -> **PASS (0 warnings, Exit 0)**
- Error Leak Guard: `node scripts/harness/error-leak-guard.mjs` -> **PASS (94/94 baseline, Exit 0)**
- Line Guard: 전 파일 `<= 195` 줄 유지 (기준 199줄 이하 충족)

## 3. 못 한 항목
- 없음 (계약 명세 100% 충족)

## 4. 범위 밖이라 안 고친 발견 사항
- `src/locales/ko.json` 및 `src/lib/finance/taxInvoice/**`는 계약 및 타 에이전트 소유권 보호 규칙에 따라 직접 수정하지 않고 신규 번역 키 목록을 상위 에이전트에 전달.
