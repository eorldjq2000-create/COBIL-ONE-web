# REPORT: BS4 — 출하 검수 스캐너 분리·디코더 연결

## 작업 번호별 대비 표

| 작업 번호 | 변경 전 | 변경 후 | 상태 |
|---|---|---|---|
| **작업 1** | `ShipmentsTable.tsx` 내부에 카메라 이펙트, Web Audio beep, 스캐너 모달 UI, 시뮬레이션 로직이 통합되어 550줄 비대화 | 검수 상태·카메라 effect·beep·모달을 `ShipmentScanInspectModal.tsx`로 완전 분리. `ShipmentsTable.tsx`는 `inspectingShipment` 상태만 보유하며 314줄로 축소 (236줄 감소) | 완료 |
| **작업 2** | video 태그만 표시하고 실제 디코더 미연결, 문자열 substring 비교 | 모달에서 `useBarcodeScannerCamera`의 `#reader`에 Html5Qrcode 디코더를 연결하고, 스캔값은 `useUnifiedScan` 훅을 통해 `/api/inventory/scan-resolve`로 서버 표준 해석 | 완료 |
| **작업 3** | 부분 문자열 `includes` 매칭 및 수량 누락 시 1 자동 대체 | `shipmentScan.logic.ts`: `lineKeysOf(shipment)`(READY=`lines[].item_key`, 출하됨=`items[]`의 `inventory_item_id`/`item_id`), `matchScan`(정확 일치만, doc id 또는 sku_code), `applyInspect`(`OK`/`OVER`/`NOT_IN_SHIPMENT`/`AMBIGUOUS`/`INVALID_QTY`), `isInspectionComplete`, 수량 `qty ?? quantity` 정수 미충족 시 `INVALID_QTY` 판정 | 완료 |
| **작업 4** | `useBarcodeScannerCamera`의 정리 함수가 setTimeout 내부 비동기 콜백에 갇혀 언마운트 시 `stop()` 미동작 | 정리 함수를 `useEffect` 최상위로 올려 언마운트 시 `html5QrCodeRef`를 통해 `stop()` 호출 보장. 순수 선택 함수 `pickCamera(cameras)`를 `useBarcodeScannerCamera.logic.ts`로 분리 | 완료 |
| **작업 5** | 하드코딩 완료 버튼 문구 | 완료 버튼 문구(`검수 완료 및 패킹 확정`) 및 `toast.success("출하 검수 승인이 완료되었습니다!")`, 세션 종료(`onClose`) 동작 유지 (저장 없음, D9 확정) | 완료 |

---

## 변형 입력 테스트 목록

### 1. `src/app/[lang]/orders/shipments/components/shipmentScan.logic.test.ts`
- **READY vs SHIPPED 양쪽 스키마**:
  - `READY 스키마: lines[].item_key 목록을 추출한다`
  - `SHIPPED 스키마: items[] 의 inventory_item_id 또는 item_id 를 추출한다`
  - `빈 출하건이거나 품목이 없으면 빈 배열을 반환한다`
- **수량 변형 ("3"·"0"·"-1"·소수·없음)**:
  - `유효한 정수 문자열 "3" 및 숫자 3은 정상 파싱한다`
  - `"0", "-1", 음수, 소수, 없음은 1로 대체하지 않고 null(INVALID_QTY)을 반환한다`
- **매칭 변형 (부분 일치 불가, 대소문자 SKU, 중복 줄, 목록 외, AMBIGUOUS)**:
  - `부분 문자열("a")은 일치하지 않고 NOT_IN_SHIPMENT를 반환한다`
  - `대소문자 SKU ("sku-abc")는 정확 일치한다`
  - `doc id 일치 ("doc-2")는 정상 매칭된다`
  - `출하 목록에 없는 품목은 NOT_IN_SHIPMENT를 반환한다`
  - `같은 품목 두 줄이 있으면 AMBIGUOUS를 반환한다`
  - `AMBIGUOUS 해석 결과가 들어오면 AMBIGUOUS를 반환한다`
- **검수 적용 및 완료 판정 (정상, 초과, 목록 외, 비정상 수량, 전수 검수 완료)**:
  - `정상 스캔 시 OK를 반환하고 counts를 증가시킨다`
  - `수량 초과 스캔 시 OVER를 반환한다`
  - `목록 외 스캔 시 NOT_IN_SHIPMENT를 반환한다`
  - `수량이 비정상인 줄은 INVALID_QTY를 반환한다`
  - `isInspectionComplete: 모든 품목의 수량을 충족했을 때만 true`

### 2. `src/hooks/useBarcodeScannerCamera.logic.test.ts`
- **카메라 장치 선택 (빈 배열/label 없음/대소문자 back/rear)**:
  - `빈 배열 입력 시 undefined를 반환한다`
  - `배열이 아니거나 null/undefined 입력 시 undefined를 반환한다`
  - `카메라 객체에 label이 없거나 비어있는 경우 undefined를 반환한다`
  - `후면 키워드가 없는 카메라 목록에서는 undefined를 반환한다`
  - `back 키워드가 포함된 카메라를 선택한다 (대소문자 무관)`
  - `rear 키워드가 포함된 카메라를 선택한다 (대소문자 무관)`

---

## verify 실행 결과 (끝 10줄)

```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (647) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
