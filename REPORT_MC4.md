# REPORT — MC4 GENERATE-PO-VENDOR

## 1. 계획 대비 구현 표 (작업 1~4)

| 항목 | 기존 (AS-IS) | 변경 후 (TO-BE) | 구현 위치 |
| :--- | :--- | :--- | :--- |
| **1. 거래처 검증 (`vendorResolve.ts`)** | `Clients` DB 확인 없음. 클라이언트가 넘긴 문자열을 그대로 사용. | `resolveVendors(db, cc, materials)`: ID 우선(`Clients/{id}` get), 이름 차선(`Clients.where('name','==',이름).limit(1)`) 조회. 둘 다 없으면 `null`(미확인). ID/이름 단위 인메모리 캐싱으로 1회만 조회. **이름을 ID로 쓰는 코드 완전 삭제**. | `vendorResolve.ts` |
| **2. route 순서 및 예외/제외 처리** | 빈 값·'미지정'만 거절. '협력사' 등 미등록 가짜 거래처도 PO 생성됨. | 권한 → Idempotency-Key → 멱등 처리 → 부족분 필터 → 수량 검증 → **거래처 확인(새)** 순서 엄수. 미확인 자재는 발주에서 **제외**. 확인된 자재가 0개면 `400` (`[첫 미확인 자재명] 거래처 정보가 누락되었습니다. 품목에 실제 거래처를 지정하세요.`, createOrder 0회). 1개 이상이면 진행 및 `excludedCount`·`excludedItems` 반환. | `route.ts` |
| **3. 거래처 ID 기준 그룹화 및 PO Payload** | 거래처 이름 문자열 기준 그룹화. ID 누락 시 이름을 ID로 폴백(`vendorId = ... \|\| vendorName`). | **거래처 ID 기준 그룹화** (`vendorGroups[vendor.vendorId]`). PO의 `vendor_id`는 확인된 Clients 문서 ID, `vendor_name`은 확인된 거래처명 매핑. 신용 한도 검사 등 후속 로직 정상 연결. | `route.ts` |
| **4. 빈 값·미지정 거부 흡수** | route 내부 루프에서 `if (!vendor \|\| vendor === '미지정')` 400 반환. | `vendorResolve` 검증 로직으로 완전 흡수 (이름 없거나 미지정이면 미확인 처리 → 확인 자재 0개면 400 반환). | `route.ts`, `vendorResolve.ts` |

---

## 2. 기존 테스트 픽스처 변경 목록 (파일·행)

기존 단언(`expect`)은 단 한 줄도 수정하거나 삭제하지 않고 오직 목 픽스처에 `Clients` 문서를 추가하는 변경만 적용했습니다.

1. **`src/app/api/mrp/generate-po/route.test.ts`**
   - **행**: 129~139행
   - **내용**: `ignores client unitPrice 999999 and applies master item price on server` 테스트의 `mockDb`에 `Clients` 컬렉션 픽스처 추가 (`where('name', '==', '(주)한국알루미늄')` 질의 시 `{ id: 'CLIENT-ALU-01', data: () => ({ name: '(주)한국알루미늄' }) }` 반환). 단언 무수정 통과.

2. **`src/app/api/mrp/generate-po/route.canonical.test.ts`**
   - **행**: 6행, 16~29행
   - **내용**: `clientStore` 픽스처(`VEND-A: { name: '공급사A' }`, `VEND-B: { name: '공급사B' }`) 추가 및 `col === 'Clients'`에 대한 `doc().get()`과 `where('name', '==', 'Vendor A')` 쿼리 핸들러 추가. 200줄 초과 방지를 위한 픽스처 객체 포맷팅 압축 (단언 무수정 유지).

---

## 3. 테스트 목록 및 결과

### A. 신규 테스트 (`src/app/api/mrp/generate-po/route.vendor.test.ts`)
- `POST /api/mrp/generate-po - Vendor Validation (MC4)`
  1. `1. rejects unconfirmed vendor name alone with 400 and createOrder 0`
  2. `2. rejects unconfirmed vendor id alone with 400 and createOrder 0`
  3. `3. resolves vendor by name and uses doc id for PO`
  4. `4. excludes unconfirmed items, creates PO for valid items, and returns excludedItems`
  5. `5. separates groups when vendors have same name but different ids`
  6. `6. reads client doc once when multiple materials share same id (cache check)`
  7. `7. ensures vendor name is never used as vendor_id in PO payload or response`

### B. 기존 테스트 유지 검증
- `src/app/api/mrp/generate-po/route.test.ts` (5건 통과)
  - `rejects without canWriteProduction permission with 403`
  - `rejects request missing Idempotency-Key header with 400`
  - `handles duplicate Idempotency-Key by returning 200 and performing 0 new writes`
  - `rejects with 400 when vendor information is missing`
  - `ignores client unitPrice 999999 and applies master item price on server`
- `src/app/api/mrp/generate-po/route.canonical.test.ts` (4건 통과)
  - `rejects without permission with 403 and zero createOrder calls`
  - `allows access if user has canWriteProduction permission`
  - `allows access if user has canManageWarehouse permission`
  - `calls PurchaseService.createOrder with canonical payload grouped by vendor`

---

## 4. verify 실행 결과 (끝 10줄)

```text
 Test Files  7 passed (7)
      Tests  38 passed (38)
   Start at  23:39:30
   Duration  10.14s (transform 1.45s, setup 0ms, import 61.49s, tests 298ms, environment 2ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- **Exit Code**: 0
