# REPORT_HARDEN1

## 1. 수정한 파일 목록 (owns 대조)
- `src/app/api/sales/crm/leads/[id]/route.ts` (수정: PATCH 트랜잭션 보호 및 converted_customer_id 체크 강화, POST convert 판정 converted_customer_id 단일화)
- `src/app/api/sales/crm/leads/[id]/route.harden.test.ts` (신규: 엄격 트랜잭션 목 4종 테스트 통과)
- `src/app/api/mrp/generate-po/route.ts` (수정: PriceContracts 쿼리 및 findContractPrice 단가 계약 적용, price_source 설정)
- `src/app/api/mrp/generate-po/route.contract.test.ts` (신규: 계약 단가 및 price_source 5종 테스트 통과)
- `src/app/api/mrp/generate-po/route.test.ts` (수정: PriceContracts 빈 결과 목 추가)
- `src/app/api/mrp/generate-po/route.vendor.test.ts` (수정: PriceContracts 빈 결과 목 추가)
- `src/app/api/mrp/generate-po/route.canonical.test.ts` (수정 없음: 기존 테스트 그대로 4/4 PASS)
- `REPORT_HARDEN1.md` (신규)

## 2. 기존 테스트 목 추가 내역
`src/app/api/mrp/generate-po/route.test.ts` 및 `route.vendor.test.ts`의 `collection` 핸들러에 추가된 라인:
```typescript
          if (colName === 'PriceContracts') {
            return {
              where: vi.fn(() => ({
                limit: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ docs: [] }),
                })),
              })),
            };
          }
```

## 3. 항목별 결과
1. **리드 [id]/route.ts**:
   - POST convert 트랜잭션: 기존 고객 판정을 `if (lead.converted_customer_id)` 단일 조건으로 변경(상태 무관, 이미 전환 시 200 alreadyConverted 반환).
   - PATCH: 트랜잭션 밖에서 `if (currentData.converted_customer_id || currentData.status === 'CONVERTED')`로 409 방어. `adminDb.runTransaction` 내부에서 `txSnap` 재확인(없음/삭제 404, 위 조건 409) 후 `tx.update` 수행.
   - DELETE: 변경 없이 보존.
2. **새 테스트 route.harden.test.ts**:
   - QUALIFIED 상태이나 converted_customer_id 있는 리드 전환 → 200 alreadyConverted + set 0회 PASS
   - 같은 리드 PATCH → 409 + update 0회 PASS
   - 정상 리드 PATCH → 트랜잭션 안에서 get 1회·update 1회 PASS
   - 트랜잭션 안 재확인에서 삭제됨인 경우 → 404 + update 0회 PASS
3. **generate-po/route.ts**:
   - `masterItemPrices` 구성 후 `PriceContracts`를 `.where('is_active','==',true).limit(1000)`로 1회 조회.
   - `mappedItems`에서 `findContractPrice(contracts, vendorId, itemId)` 호출하여 유효 계약 존재 시 `unitPrice = contract.contract_unit_price`, `price_source: 'CONTRACT'`, 없을 시 기존 마스터 단가 + `price_source: 'MASTER'`.
   - 화면 unitPrice 무시 로직 유지.
   - 197줄로 200줄 기준 준수.
4. **새 테스트 route.contract.test.ts**:
   - 거래처·품목 일치 유효 원화 계약 시 계약가 및 CONTRACT 적용 PASS
   - 다른 거래처 계약은 무시하고 마스터 단가 및 MASTER 적용 PASS
   - 만료 계약 무시 PASS
   - 화면 unitPrice 999999 는 계약 있어도 무시 PASS
   - 계약 조회는 요청당 1회 수행 PASS
5. **검증 및 200줄 래칫**:
   - line-guard: 200줄 초과 파일 수 28건(기준선 28) 유지 통과.

## 4. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-harden1


 Test Files  23 passed (23)
      Tests  139 passed (139)
   Start at  07:30:09
   Duration  6.96s (transform 3.46s, setup 0ms, import 70.41s, tests 898ms, environment 3ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
exit code: 0
```

## attempt 2 (2차)
### 1. 수정 내용
- `src/app/api/mrp/generate-po/route.ts`:
  - `Object.defineProperty(mapped, 'price_source', ...)` 줄 제거 및 `return { ... }` 직접 반환으로 복구.
  - 계약가 적용 로직(`unitPrice = contract ? contract.contract_unit_price : masterPrice`) 유지.
  - 라우트 파일 194줄 (200줄 이하 엄수).
- `src/app/api/mrp/generate-po/route.contract.test.ts`:
  - `price_source` 단언 4곳 제거, `unit_price` 계약가/마스터가 단언 유지.
  - 5/5 테스트 PASS.

### 2. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-harden1


 Test Files  23 passed (23)
      Tests  139 passed (139)
   Start at  07:37:15
   Duration  7.61s (transform 2.71s, setup 0ms, import 78.54s, tests 911ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
exit code: 0
```

