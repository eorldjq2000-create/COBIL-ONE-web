# REPORT — PRICE1 단가 계약을 발주에 적용

## 1. 수정한 파일 목록 (owns 대조)
- `src/lib/scm/priceMasterEngine.ts` (owns 일치, 105줄)
- `src/lib/scm/priceMasterEngine.contract.test.ts` (owns 일치, 101줄)
- `src/services/purchase.service.ts` (owns 일치, 185줄)
- `src/services/purchase.service.contract.test.ts` (owns 일치, 169줄)
- `src/services/purchase.service.test.ts` (owns 일치, 132줄)
- `src/services/purchase.service.branch.test.ts` (owns 일치, 99줄)
- `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts` (owns 일치, 188줄)
- `REPORT_PRICE1.md` (owns 일치)

모든 파일 200줄 이하 준수.

## 2. 항목별 구현 결과
1. **엔진 (`priceMasterEngine.ts`)**:
   - `findContractPrice(contracts, vendorId, itemId, dateStr)` 구현.
   - `vendor_id`, `item_id`, `isContractValid(c, dateStr)`, KRW(누락 포함) 유효 계약 중 최저 `contract_unit_price` 계약 반환. 없으면 `null`.
2. **새 테스트 (`priceMasterEngine.contract.test.ts`)**:
   - 일치 / 다른 거래처 무시 / 다른 품목 무시 / 기간 전·후 무시 / valid_to null 유효 / is_active false 무시 / USD 무시 / currency 없음 = KRW / 두 계약 중 낮은 값 / 빈 배열 null 총 10건 통과.
3. **서버 (`purchase.service.ts`)**:
   - `payload.vendor_id` 존재 시 `PriceContracts.where('vendor_id', '==', payload.vendor_id).limit(500)` 트랜잭션 읽기 수행 (쓰기 및 doc 번호 채번 전 실행).
   - `expected_date` 시작 10자 또는 KST 날짜 기준 계약 조회.
   - 계약 있음 + 단가 0 -> 계약가 적용, `price_source: 'CONTRACT'`.
   - 계약 있음 + 단가 다름 -> 화면 단가 유지, `contract_price`, `price_deviation: true`, `price_source: 'MANUAL'`.
   - 계약 있음 + 단가 같음 -> `price_source: 'CONTRACT'`.
   - 계약 없음 -> `price_source: 'MANUAL'`.
   - `total_price` 및 `totalOrderAmount` 확정 단가로 계산.
4. **새 테스트 (`purchase.service.contract.test.ts`)**:
   - 엄격 트랜잭션 목(쓰기 후 읽기 차단) 기반 7건 시나리오 전건 통과.
5. **화면 (`usePurchaseOrderFormLogic.ts`)**:
   - `selectedSupplierId` 확인 완료.
   - `handleSelectPredefinedItem`에서 품목 단가 선적용 후 `/api/scm/price-master?item_id=` 호출하여 유효 계약가 존재 시 `unit_price` 자동 갱신.
   - 비동기 응답 도착 시 동일 index 및 동일 품목 검증 후 반영.
6. **기존 테스트 보정 내용**:
   - `purchase.service.test.ts`:
     ```ts
     // line 42
     return { exists: false, forEach: vi.fn(), docs: [] };
     // line 63
     if (subColl === 'PriceContracts') return { where: vi.fn(() => ({ limit: vi.fn(() => ({ id: 'mock-price-query' })) })) };
     ```
   - `purchase.service.branch.test.ts`:
     ```ts
     // line 28
     mocks.transaction.get.mockResolvedValue({ exists: false, docs: [] });
     // line 40
     if (sub === 'PriceContracts') return { where: vi.fn(() => ({ limit: vi.fn(() => ({ id: 'mock-price-contracts' })) })) };
     ```
   기존 단언 변경 없이 목에 PriceContracts 빈 결과만 추가.

## 3. verify 실제 출력 및 exit code
- Exit code: 0
- 실제 출력 (끝 10줄):
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-price1


 Test Files  210 passed (210)
      Tests  1196 passed (1196)
   Start at  07:04:13
   Duration  34.93s (transform 19.99s, setup 0ms, import 340.60s, tests 6.07s, environment 38ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목
- 없음 (전부 구현 완료)

## 5. 범위 밖 발견 사항 (미수정)
- 없음
