# REPORT C1-5 — 견적 목록 "계약으로 전환" 버튼 + 전환 창

## 1. 구현 개요
- **의도**: C1-5 견적→계약 전환 다섯 번째 조각(화면). 견적 목록에 "계약으로 전환" 버튼 및 "계약 {번호} ›" 링크를 추가하고, 기간·조건 입력, 줄별 공급가, 막힌 이유 및 겹침 줄이기 선택, 미리보기 자동 갱신, 확정이 포함된 모달 전환 창을 구현.
- **다국어(i18n)**: 4개 로케일(`ko`, `en`, `ja`, `zh`)에 52개 키 등록 완료, JSX 내 하드코딩 한국어 0건, 동적 t 호출 래칫 0건 유지.
- **모달 및 뷰포트**: `ModalPortal`을 통한 안전한 포탈 렌더링, 375px 반응형 전체화면 시트 및 품목 카드 뷰 구현.

## 2. owns 파일 목록 대조
수정 및 생성 파일 전부 `PLAN.md` owns 범위 내 일치:
- `src/app/[lang]/orders/quotations/page.tsx` (수정)
- `src/components/sales/contracts/ConvertToContractModal.tsx` (신규, 196줄)
- `src/components/sales/contracts/ConvertLinesTable.tsx` (신규, 154줄)
- `src/components/sales/contracts/useContractPreview.ts` (신규, 98줄)
- `src/components/sales/contracts/convertModal.logic.ts` (신규, 147줄)
- `src/components/sales/contracts/convertModal.logic.test.ts` (신규, 162줄)
- `src/types/orders/quotations.ts` (수정)
- `src/locales/ko.json` (수정)
- `src/locales/en.json` (수정)
- `src/locales/ja.json` (수정)
- `src/locales/zh.json` (수정)
- `REPORT_C1-5.md` (신규)

## 3. page.tsx 변경 내역 및 줄 수
- **늘어난 줄 수**: 11줄 (제약 조건: 15줄 이내 준수)
- **변경 사항**:
  - `ConvertToContractModal` import (1줄)
  - `convertingQuotation` 상태 선언 (1줄)
  - 테이블 액션 버튼 영역: `contract_id` 보유 시 "계약 {번호} ›" 링크, 미보유 시 "계약으로 전환" 버튼 (6줄)
  - 모달 조건부 렌더링부 (3줄)
- **권한 처리**: 기존 `page.tsx`에 권한 판정 로직이 없어 클라이언트는 버튼을 상시 노출하고 백엔드 C1-3 API(`CONTRACT_FORBIDDEN` 403)에서 권한 W를 안전하게 차단/방어함.
- **375px 모바일 레이아웃**: 버튼 넘침 시 기존 테이블 줄 레이아웃 유지 (새 "더보기" 메뉴 추가 없이 기존 반응형 유지).

## 4. 조각별 구현 상세
1. `convertModal.logic.ts`:
   - `defaultValidFrom(todayKst)`: 내일 날짜 계산 (월/연도 경계 순수 함수)
   - `canSubmit(state)`: 종료일, 거래처, can_confirm, 미제출 상태 검증
   - `summaryCounts(lines)`: `blocked`, `needsChoice` 건수 계산
   - `reasonMessageKey(reason_code)`: 사유 코드 10개 키 매핑 + UNKNOWN 폴백
   - `errorBannerKey(code)`: PREVIEW_STALE, ALREADY_CONTRACTED, CONTRACT_FORBIDDEN, NETWORK, GENERIC 매핑
   - `buildPreviewBody(state)`: 빈 client_id 제외, 체크된 resolutions만 전달
   - `newIdempotencyKey()`: crypto.randomUUID 기반 멱등키 생성
   - `warningKeys(warnings)`: QUOTE_EXPIRED, ALREADY_ORDERED, SELLER_PROFILE_MISSING 매핑
2. `useContractPreview.ts`:
   - 0.4초 디바운스, `valid_to` 미입력 시 호출 방지, 요청 시퀀스 카운터로 지연 응답 폐기, 로딩 및 에러 상태 관리
3. `ConvertToContractModal.tsx` & `ConvertLinesTable.tsx`:
   - 와이어프레임 W2 준수: 상단 경고 띠 / 에러 띠, 거래처 선택, 기간 설정, 조건 200자/특약 1000자, 품목 테이블 및 겹침 기간 단축 체크박스
   - 확정 시 409 PREVIEW_STALE 응답의 preview로 테이블 즉시 갱신
   - 성공 시 토스트 알림 후 모달 닫기 및 `/{lang}/orders/sales-contracts?id={contract_id}` 이동 (C1-6 화면 대상이므로 현재 404 정상)
4. `quotations.ts`:
   - `Quotation` 인터페이스에 `contract_id?: string; contract_no?: string; contracted_at?: unknown` 추가
5. `convertModal.logic.test.ts`:
   - 15개 단위 테스트 전체 통과 (사유 코드 10종 고유성, canSubmit 경계조건, buildPreviewBody 필터링 등)

## 5. Verify 실제 실행 결과
- **명령**: `node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/sales/contracts src/app/[lang]/orders/quotations/page.tsx src/types/orders/quotations.ts && npx vitest run src/components/sales/contracts && npm run check-i18n && node scripts/harness/line-guard.mjs`
- **종료 코드 (Exit Code)**: `0` (ALL PASS)
- **실행 출력 끝 10줄**:
```
 Test Files  1 passed (1)
      Tests  15 passed (15)
   Start at  20:50:21
   Duration  229ms (transform 29ms, setup 0ms, import 44ms, tests 9ms, environment 0ms)

> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 7705
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (80) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
