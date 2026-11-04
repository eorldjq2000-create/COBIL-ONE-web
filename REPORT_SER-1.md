# REPORT_SER-1: 시리얼 대장·바코드 입출고 결함 수정

## 1. 개요 및 계약 이행
- **계약 ID**: SER-1 (`docs/plans/MODULES/SER-1.md`)
- **목표**: 회사 단위 시리얼 대장(`SerialLedger`)과 기존 하위 경로(`Serials`) 동시 갱신, 재입고 409(`SERIAL_ALREADY_IN`), 없는 시리얼 출고 409(`SERIAL_NOT_IN_STOCK`) 결함 수정.
- **수정/생성 파일 (owns 기준)**:
  - `src/lib/inventory/serials/types.ts` (신규)
  - `src/lib/inventory/serials/serialKey.ts` (신규)
  - `src/lib/inventory/serials/isSerialItem.ts` (신규)
  - `src/app/api/warehouse/barcode/serialState.ts` (수정)
  - `src/app/api/warehouse/barcode/route.golden.test.ts` (수정)
  - `tests/rules/serials.rules.test.ts` (신규)

## 2. 세부 구현 사항
1. **시리얼 대장 키 및 참조 규격**:
   - `Companies/{cc}/SerialLedger/{item_id}__{serial}` 결정적 ID 설계.
   - `status`: `'IN' | 'OUT' | 'SHIPPED' | 'RETURNED' | 'SCRAPPED'`.
   - `history`: `[{ at, action, ref, by, memo }]` 이벤트 타임라인 보존.
2. **바코드 입/출고 동시 갱신**:
   - 입고(`add`): 대장 또는 기존 경로에 `IN` 상태인 시리얼 재입고 시 409 `SERIAL_ALREADY_IN` 발생 및 쓰기 0 보장. `OUT`/`RETURNED` 상태 시리얼은 재입고 허용.
   - 출고(`subtract`): 대장에 없거나 `IN` 상태가 아닌 시리얼 출고 시 409 `SERIAL_NOT_IN_STOCK` 반환 (기존 500 오류 방지).
   - 대장 원본과 기존 `Lists/{listId}/Items/{itemId}/Serials/{serial}` 하위 컬렉션을 동일 트랜잭션에서 원자적 갱신.
3. **단일 원본 규칙 진단 (`tests/rules/serials.rules.test.ts`)**:
   - 에뮬레이터 가드 장착 및 `firestore.rules` 정적 진단 통과.

## 3. 규칙 및 인덱스 변경 제안 목록 (단일 원본)
- `firestore.rules` 내 `Lists/{listId}/Items/{itemId}` 하위 읽기 규칙 추가 제안:
  ```
  match /Lists/{listId} {
    ...
    match /Items/{itemId} {
      allow read: if isAuthenticated() && belongsToCompany(companyCode);
      match /Serials/{serialId} {
        allow read: if isAuthenticated() && belongsToCompany(companyCode);
      }
    }
  }
  ```
- `SerialLedger`는 권한 격리 및 지점 스코프 보장을 위해 서버 API(`/api/inventory/serials/**`)를 통해서만 접근하도록 제한.

## 4. 검증 결과
- `npx vitest run src/app/api/warehouse/barcode`: 9개 파일 52개 테스트 전원 통과 (PASS).
- `npx vitest run --config vitest.rules.config.mts tests/rules/serials.rules.test.ts`: 통과 (PASS).
- `node scripts/harness/line-guard.mjs`: 199줄 이하 전원 통과 (PASS).
- `node scripts/harness/kst-guard.mjs`: 통과 (PASS).
- `node scripts/harness/error-leak-guard.mjs`: 통과 (PASS).
