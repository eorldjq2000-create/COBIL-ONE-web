# REPORT_BS3 — 입구 3곳 연결 (모바일 입출고·창고 스캔 모달·입고 검수)

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 내용 및 반영 파일 | 상태 |
|---|---|---|---|
| 작업 1 | 모바일 입출고: `onScanSuccess` 가 `useUnifiedScan` 으로 해석 → FOUND 면 `materialCode = item.sku_code`·창고 select 를 `listId` 로 매칭, AMBIGUOUS 면 선택 목록 렌더링, NOT_FOUND 면 `t('등록되지 않은 바코드입니다.')` 토스트(재고 호출 안 함), 수동 입력 필드 유지 | `src/components/mobile/modals/MobileStockInOutModal.tsx` (`useUnifiedScan` 연동, `ambiguousItems` 선택 목록, 172줄로 200줄 이하 준수) | 완료 |
| 작업 2 | `useScanResultHandler.handleScanProcess`: 클라 조회를 `useUnifiedScan` 으로 교체. 현재 창고에서 FOUND 면 기존 흐름, 다른 창고에서만 발견되면 안내 토스트 후 그 창고 품목으로 전환하지 않고 register 미진행(오등록 방지), AMBIGUOUS 선택 처리 | `src/hooks/useScanResultHandler.ts` (`scanUnified` 교체, 타 창고 품목 안내 토스트 및 오등록 차단, 191줄로 200줄 이하 준수) | 완료 |
| 작업 3 | 입고 검수: `:61,69` 가짜 `BAR-…` 생성 삭제 → 실제 `barcode`/`sku_code`(부재 시 `item_id` 로 서버 해석 1회) 사용. `applyScan(lines, counts, resolvedItemId)` 순수 함수 로직 적용(첫 스캔 1, 초과 시 `OVER` 수량 불변, 목록 외 `NOT_IN_ORDER`, 제출 변경 없음) | `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx`, `src/app/[lang]/orders/inbound/inspect/components/inspectScan.logic.ts` | 완료 |
| 작업 4 | 신규 문구는 `t('…')` 리터럴 + ko.json 앵커(`"자재 코드 / 바코드"`) 뒤에만 삽입 | `src/locales/ko.json` (`"자재 코드 / 바코드"` 앵커 직후 신규 키 7종 삽입) | 완료 |

## 2. 변형 입력 테스트 목록

### `src/app/[lang]/orders/inbound/inspect/components/inspectScan.logic.test.ts`
- `첫 스캔=1: 첫 스캔 시 해당 라인의 good_qty는 1이 되고 counts가 1로 기록된다`
- `기대수량과 같은 횟수: 기대수량만큼 스캔하면 good_qty가 기대수량과 일치하고 OK 반환`
- `초과 +1(수량 불변·OVER): 기대수량을 초과하여 추가 스캔 시 OVER 반환 및 수량 불변`
- `동일 품목 두 라인: 첫 번째 라인이 차면 다음 라인으로 이어서 카운트 및 총 기대수량 초과 시 OVER`
- `목록 외 품목: 발주서 목록에 없는 item_id는 NOT_IN_ORDER 반환 및 수량 불변`
- `기대수량 0 라인: 기대수량이 0이면 스캔 시 즉시 OVER 반환`
- `음수/NaN/문자열 수량 라인: 비정상 expected_qty는 0으로 정제되어 OVER 처리`
- `빈 라인 배열: lines가 비어있으면 NOT_IN_ORDER 반환`
- `resolvedItemId 빈 문자열: 빈 문자열 또는 공백만 있는 경우 NOT_IN_ORDER 반환`
- `불변성(입력 배열 미변경): applyScan 실행 후 원본 lines 배열 및 객체가 변조되지 않음`
- `findMatchingLineItemId: 바코드 또는 item_id로 일치하는 라인의 item_id를 찾는다`

## 3. verify 실행 결과 (끝 10줄)

```
[i18n-checker] Currently registered translation keys count: 7121
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
