# REPORT: L3b — 생산 완료·직접 입고 LOT 추적 구현

## 1. 개요 및 구현 결과
L3b 배치 요구사항에 따라 생산 완료(완제품 증가)와 직접 입고(`type: 'IN'`) 경로에서 LOT 추적 기록을 처리하도록 구현을 완료했습니다.
- **입고 종류 인자화**: `lotInbound.ts` 내 `prepareLotInboundInTx`와 `writeLotInboundInTx`에 `inboundKind?: 'PURCHASE' | 'PRODUCTION' | 'MANUAL'`(기본값 `'PURCHASE'`)를 추가하여 V2 문서 및 `inbound_refs`에 경로별 입고 종류를 기록. 기존 구매 입고(L3a) 기본 동작은 100% 회귀 보장.
- **생산 완료 LOT (`product_lots`)**: 완제품 LOT 품목 입고 시 `product_lots`를 받아 V2 LOT 문서 2개, `LotMovements` IN 2건 기록 및 품목 `lot_assigned_qty` 카운터 증가. 합 불일치, 식품 기한 누락, 미관리 품목 또는 신규 품목 생성 경로에서 LOT 지정 시 400 거부 및 쓰기 0. LOT 품목에 `product_lots` 미지정 시 `lot_unassigned_inbound: true` 반환.
- **직접 입고 LOT (`inbound_lots`)**: 출고용 `lots`와 분리된 `inbound_lots` 필드로 수신. `type === 'IN'`일 때만 허용(`type !== 'IN'` 시 400 `INBOUND_LOTS_NOT_ALLOWED`, `type === 'IN'`에 출고용 `lots` 전달 시 400 `LOT_FIELD_MISMATCH`). 멱등 키에 `inbound_lots` 해시 반영으로 동일 키+다른 LOT 시 409, 동일 본문 재시도 시 200 Idempotent replay 보장.
- **운영 상태 주의사항**: 이 기능도 L4 배포 전에는 운영에서 LOT 품목이 없어 동작하지 않는다(켜는 화면 없음).

## 2. 기존 파일별 줄 수 변화
- `src/lib/inventory/lots/lotInbound.ts`: 191줄 → 195줄 (+4줄, 200줄 한도 충족)
- `src/app/api/production/complete/route.ts`: 107줄 → 104줄 (-3줄, 최대 +3줄 한도 충족)
- `src/app/api/production/complete/executeProductionComplete.ts`: 200줄 → 200줄 (0줄 변화, 최대 +1줄 한도 충족)
- `src/app/api/inventory/transactions/route.ts`: 193줄 → 198줄 (+5줄, 최대 +6줄 한도 충족)
- `src/app/api/inventory/transactions/parseBody.ts`: 116줄 → 121줄 (+5줄, 최대 +6줄 한도 충족)

### 신규 파일 줄 수
- `src/lib/inventory/lots/lotInbound.kind.test.ts`: 123줄 (<= 200줄)
- `src/app/api/production/complete/productionLotInbound.ts`: 101줄 (<= 200줄)
- `src/app/api/production/complete/productionLotInbound.test.ts`: 181줄 (<= 200줄)
- `src/app/api/inventory/transactions/inboundLots.ts`: 125줄 (<= 200줄)
- `src/app/api/inventory/transactions/inboundLots.test.ts`: 178줄 (<= 200줄)

모든 파일 한 줄 180자 이하 검증 통과, 금지 패턴(`typeof ... === 'function'`, `data?.()`, `?.docs ||`) 0건 확인.

## 3. verify 실행 결과 (끝 10줄)
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l3b

 Test Files  159 passed (159)
      Tests  885 passed (885)
   Start at  05:32:39
   Duration  15.84s (transform 10.53s, setup 0ms, import 141.88s, tests 10.83s, environment 41ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```
exit code: 0

## 4. 범위 밖이라 안 고친 발견 사항
- 없음. owns 경계 내에서만 작업 완료.
