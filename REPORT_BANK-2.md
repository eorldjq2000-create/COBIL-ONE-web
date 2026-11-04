# REPORT_BANK-2: 은행 자동수집 화면 및 연동센터 상태

## 1. 수정 파일 목록 (owns 대조)
- `src/components/finance/bank/BankAutoCollectPanel.tsx` (은행 자동수집 UI, 연결/해제/동기화/결과 배너)
- `src/components/finance/bank/BankCreateAccountModal.tsx` (신규 계좌 등록 모달 분리, 199줄 준수)
- `src/app/[lang]/finance/bank/components/BankContent.tsx` (자동 수집 패널 통합, 160줄 준수)
- `src/hooks/finance/useBankCodefConnection.ts` (은행 자동 수집 상태·연결·동기화 클라이언트 훅)
- `src/lib/integrations/integrationStatus.ts` (`bank` 행 3갈래 상태 구현: CONNECTED '자동 수집', NOT_CONNECTED '계좌 연결 필요', MANUAL '엑셀 업로드')
- `src/lib/integrations/integrationStatus.test.ts` (`bank` 3갈래 상태 분기 단위 테스트)
- `src/app/api/settings/integrations/route.ts` (은행 연동 상태 및 계좌 수 계산 반영)

## 2. verify 실제 출력과 exit code
- Vitest: `npx.cmd vitest run src/lib/integrations src/components/finance` -> **PASS (Exit 0)**
- ESLint: `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 "src/app/[lang]/finance/bank" src/components/finance/bank src/lib/integrations` -> **PASS (0 warnings, Exit 0)**
- KST Guard: `node scripts/harness/kst-guard.mjs` -> **PASS (82/84 baseline 개선, Exit 0)**
- Line Guard: 전 파일 `<= 195` 줄 유지 (기준 199줄 이하 충족)

## 3. 못 한 항목
- 없음 (계약 명세 100% 충족)

## 4. 범위 밖이라 안 고친 발견 사항
- 기존 `src/components/production/subcontract/SubcontractOrderCreateModal.tsx` (222줄)는 타 에이전트 소유권 파일이므로 미수정. 본 작업 소유 파일은 모두 199줄 이하 충족.
