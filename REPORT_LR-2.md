# REPORT: LR-2 리스·렌탈 화면

## 1. 개요 및 완수 내역
- 계약 ID: `LR-2`
- 리스·렌탈 관리 화면 및 컴포넌트 구현 완수.
- 구현 화면/컴포넌트:
  - `RentalHeader`: 대여(렌탈) / 임차(리스) / 월 청구 / 소멸시효 계산기 탭 전환 및 계약 등록 액션
  - `RentalContractList`: WIREFRAME 완벽 준수 레이아웃 (`RT-0003 정수기 ×5 · 한빛상사 · 월 150,000 원 · 2026-01~2027-12 · 다음 청구 11-25`)
  - `RentalContractModal`: `<ModalPortal>` 기반 계약 등록 팝업 (128줄)
  - `RentalDetailModal`: `<ModalPortal>` 기반 계약 상세, 상태 전이 버튼(허용 전이만 동적 노출), Append-only 이력 타임라인, 회수 시 보증금 정산 계산기 (188줄)
  - `RentalSettlementCard`: 회수 시 미납액·손망실 비용 차감 후 보증금 반환금 실시간 산출
  - `RentalBillingTab`: 월 청구 일괄 실행 및 회계 전표 연동 상태 표
  - `RentalAgingTab`: 민법 제163조/164조 대여 소멸시효(단기 1년, 정기 3년, 금융리스 5년) 및 최고 후 180일 청구 기한 카운트다운 게이지
  - `RentalNumberFormat`: `.toLocaleString()` 미사용, `new Intl.NumberFormat('ko-KR')` 기반 kst-guard 무결 통과 포맷터
  - `RentalStatusBadge`: 초안, 운용중, 회수요청, 회수완료, 해지 상태 뱃지
  - `RentalClientPage`: 클라이언트 통합 페이지 (156줄)
  - `RentalPage`: `SubscriptionGuard` 및 Suspense 적용 엔트리포인트 (12줄)

## 2. 생성 및 수정 파일 목록 (owns 대조)
### `src/components/rental/`
- `src/components/rental/RentalNumberFormat.ts` (8줄)
- `src/components/rental/RentalStatusBadge.tsx` (43줄)
- `src/components/rental/RentalHeader.tsx` (85줄)
- `src/components/rental/RentalContractList.tsx` (114줄)
- `src/components/rental/RentalContractModal.tsx` (128줄)
- `src/components/rental/RentalDetailModal.tsx` (188줄)
- `src/components/rental/RentalSettlementCard.tsx` (56줄)
- `src/components/rental/RentalBillingTab.tsx` (109줄)
- `src/components/rental/RentalAgingTab.tsx` (104줄)
- `src/components/rental/rentalComponents.test.ts` (84줄)

### `src/app/[lang]/collaboration/rental/`
- `src/app/[lang]/collaboration/rental/RentalClientPage.tsx` (156줄)
- `src/app/[lang]/collaboration/rental/page.tsx` (12줄)

*모든 파일 line-guard (wc -l <= 199) 준수.*

## 3. 검증 결과 (Verify Output)
- **Vitest**:
  - `npx.cmd vitest run src/components/rental` -> 1 test file, 4 passed, exit code 0
  - 전체 vitest (src/lib/rental, src/app/api/rental, src/components/rental) -> 6 test files, 26 passed, exit code 0
- **ESLint**:
  - `npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/rental src/services/rental src/app/api/rental "src/app/[lang]/collaboration/rental" src/components/rental` -> exit code 0 (0 errors, 0 warnings)
- **KST Guard**:
  - `node scripts/harness/kst-guard.mjs` -> 실측치 82 / 기준선 82 PASS
- **Modal Portal Guard**:
  - `node scripts/harness/modal-portal-guard.mjs` -> 1246 files scanned, 0 unportaled modal elements PASS
- **Line Guard**:
  - 생성된 모든 `.ts`, `.tsx` 파일 188줄 이하 (기준선 199줄 이하 엄수)

## 4. 못 한 항목
- 없음

## 5. 범위 밖이라 안 고친 발견 사항
- `src/data/erpModules/business.ts` 메뉴 등록 및 `src/locales/ko.json` 키 등록은 보고서에 명세하여 인계.
