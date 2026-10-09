# REPORT_FXCOL1: 외화 수금 입력 · 수금일 한국 날짜

## 1. 개요
- 외화 수금 입력 기능 및 KST 수금일 기본값 처리를 완료했습니다.
- 통화 선택(`USD`, `EUR`, `JPY`, `CNY`, `GBP`) 및 실시간 환율 조회 API(`/api/finance/currency/snapshot`) 연동으로 정산 환율 자동 입력 및 원화 환산액 계산을 지원합니다.
- 외화 수금 시 필수 3종 필드(`foreign_amount`, `booking_rate`, `settlement_rate`) 유효성 검증 및 403 권한 에러 토스트 처리를 구현했습니다.

## 2. 작업 항목별 결과
1. **fxCollection.logic.ts**:
   - `FX_CURRENCIES` 5개 통화 상수 정의
   - `computeKrwAmount` (JPY 100엔 환산 및 Math.round 반올림, 양수 유효성 검증)
   - `buildFxPayloadFields` (외화 모드 아닐 시 null, 비정상 값 입력 시 한국어 에러 throw)
2. **fxCollection.logic.test.ts**:
   - 9개 단위 테스트 전체 PASS (USD 계산, JPY 100엔당 계산, 반올림, 0/음수/NaN 처리, 외화모드 비활성 null, 빈 값 throw 등)
3. **useSalesDashboard.ts**:
   - `colForm` 초기값에 `date: toKstDateString()`, `is_fx: false`, `currency: 'USD'`, `foreign_amount: ''`, `booking_rate: ''`, `settlement_rate: ''` 추가
4. **CollectionFxFields.tsx**:
   - 외화 수금 토글 체크박스, 통화 select, 외화 금액, 발생 환율(직접 입력 안내문구), 정산 환율, 원화 환산액 미리보기 UI 구성
   - 체크 켜기/통화 변경 시 환율 스냅샷 API 자동 조회 및 정산 환율 주입
5. **CollectionFormModal.tsx**:
   - 금액 입력란 위에 `CollectionFxFields` 배치
   - 외화 수금 모드 활성화 시 원화 금액 입력란 `readOnly={true}` 및 `computeKrwAmount` 실시간 자동 동기화 (`useEffect`)
6. **useSalesCollectionActions.ts**:
   - payload에 `buildFxPayloadFields` 결과 병합 (검증 실패 시 toast.error 후 중단)
   - 등록 성공 시 KST 날짜 및 FX 필드 초기화
   - 403 권한 거부 시 서버 에러 문구 toast 안내
7. **로케일 4종 (ko, en, ja, zh)**:
   - `collection.fx.toggle`, `collection.fx.foreignAmount`, `collection.fx.bookingRate`, `collection.fx.bookingHint`, `collection.fx.settlementRate`, `collection.fx.krwPreview`, `collection.fx.per100Yen` 등록 완료

## 3. 수정 파일 (owns 대조)
- `src/components/sales/CollectionFormModal.tsx`
- `src/components/sales/CollectionFxFields.tsx`
- `src/components/sales/fxCollection.logic.ts`
- `src/components/sales/fxCollection.logic.test.ts`
- `src/hooks/sales/useSalesCollectionActions.ts`
- `src/hooks/useSalesDashboard.ts`
- `src/locales/ko.json`
- `src/locales/en.json`
- `src/locales/ja.json`
- `src/locales/zh.json`
- `REPORT_FXCOL1.md`

## 4. 검증 결과 (verify exit 0)
- 명령: `node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/sales/CollectionFormModal.tsx src/components/sales/CollectionFxFields.tsx src/components/sales/fxCollection.logic.ts src/components/sales/fxCollection.logic.test.ts src/hooks/sales/useSalesCollectionActions.ts src/hooks/useSalesDashboard.ts && npx vitest run src/components/sales src/hooks/sales src/app/api/trade/collections src/lib/finance && npm run check-i18n && node scripts/harness/line-guard.mjs`
- 결과: **PASS (exit code: 0)**

### verify 끝 10줄 출력 원문
```
[i18n-checker] Currently registered translation keys count: 7607
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (650) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
