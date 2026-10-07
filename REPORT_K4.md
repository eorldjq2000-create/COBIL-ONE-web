# REPORT_K4

## 1. 동작 1~7 대비 표

| 항목 | 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| 1. 창고 선택 필수 | `selectedListId === 'all'` 시 저장 안 함, 안내 토스트, API 0회 | `selectedListId === 'all'` 및 미선택 시 `toast.error(t("붙여넣기 전에 창고를 선택하세요"))`, early return | 일치 |
| 2. 행 수 검증 | 0행 무시, 200행 초과 시 저장 안 함, 안내 토스트, API 0회 | 0행 즉시 return, 200행 초과 시 `toast.error(t("한 번에 200행까지 붙여넣을 수 있습니다"))`, API 0회 | 일치 |
| 3. 사전 전수 판정 | 구분(IN/OUT)·수량(1 이상 정수)·품목(정확 일치 1건, 중복 불가) 사전 판정, 미충족 시 해당 행만 건너뜀 | 구분 미일치시 '구분 없음', 수량 오류시 '수량 오류', 품목 미존재시 '품목 없음', 중복시 '품목명 중복' 사유 기록 및 건너뜀 | 일치 |
| 4. 순차 단건 POST | 통과 행 순서대로 1건씩 POST, 새 idempotencyKey, memo 조합, reason_code/allow_negative 제외 | for-of 순차 `POST /api/inventory/transactions`, `crypto.randomUUID()`, `target / memo` 조합, 재고 부족 대응 | 일치 |
| 5. 부분 실패 계속 | INSUFFICIENT_STOCK 등 실패 응답 시 실패 기록 후 다음 행 진행 | try-catch 및 status/code 확인 후 `failedCount++`, issues 사유 기록 후 루프 계속 | 일치 |
| 6. 요약 토스트 및 중복 방지 | "저장 n건 · 건너뜀 m건 · 실패 k건" + 최대 5행 사유, 실행 중 재호출 방지 | `isProcessingRef` 가드, `toast` 요약 출력(`저장 n건 · 건너뜀 m건 · 실패 k건 (행 번호: 사유)`), 완료 후 해제 | 일치 |
| 7. 기존 팝업 문구 삭제 및 i18n | 기존 없는 팝업 안내 삭제, 모든 문구 `t()` + 4개 로케일 | '등록 팝업에서 저장해 주세요' 삭제, 신규 키 9종 `ko/en/ja/zh.json` 동기화 | 일치 |

## 2. 테스트 이름

- `'all' 창고 선택 시 API 호출 없이 창고 선택 안내 토스트`
- `201행 초과 시 API 호출 없이 200행 제한 안내 토스트`
- `구분 '입고'·'OUT'·'' 혼합 시 빈 구분 행만 건너뜀`
- `수량 1.5, 0, -3 등 정수가 아닌 행은 건너뜀`
- `이름 없는 품목 및 중복 품목명은 건너뜀 (자동 생성 0)`
- `정상 3행 순차 POST, 행 순서 보장, 독립 idempotencyKey, 정확한 페이로드`
- `2번째 행 INSUFFICIENT_STOCK 시 3번째 계속 진행 및 요약 저장 2 · 실패 1`
- `진행 중 재호출 시 무시`

## 3. verify 끝 10줄

```text
 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  20:12:01
   Duration  306ms (transform 48ms, setup 0ms, import 75ms, tests 10ms, environment 0ms)

[i18n-checker] Currently registered translation keys count: 6759
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (36) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (95) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (670) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
