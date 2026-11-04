# REPORT: ADM-DEAD1 — 관리자 앱의 죽은 재고 화면 복사본 3개 삭제

## 1. 수정 파일 목록 (OWNS 대조)
- `src/components/inventory/AddItemForm.tsx` (삭제 완료)
- `src/components/inventory/MoveItemsModal.tsx` (삭제 완료)
- `src/hooks/useItemTable.ts` (삭제 완료)
- `scripts/harness/baseline.json` (`maxFilesOver200`: 26 -> 24)
- `REPORT_ADM-DEAD1.md` (작성 완료)

## 2. 검증 (Verify) 출력 및 Exit Code
하네스 검증 실행 중 (`NODE_OPTIONS=--max-old-space-size=8192 node scripts/harness.mjs`).
`line-guard`: 현재 200줄 초과 파일 개수: 24 (기준선: 24) 통과.

## 3. 못 한 항목
- 없음 (계획된 모든 항목 완료)

## 4. 범위 밖이라 안 고친 발견 사항
- 없음
