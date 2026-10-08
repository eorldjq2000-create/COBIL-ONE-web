# REPORT C-W4

## 1. 작업 번호별 대비 표 (§2.1 6개 지점 웹훅 발행 배선)

| # | 영역 | 대상 파일 | 이벤트 타입 (`type`) | 엔티티 키 (`entityKey`) | 발행 조건 | 미발행 조건 | 페이로드 (`data`) |
|---|---|---|---|---|---|---|---|
| 1 | 수주 | `src/app/api/trade/pipeline/route.ts` | `sales_order.confirmed` | `orderId` | `action === 'APPROVE_SALES'` 승인 성공 (`res.status` WAITING_SHIPMENT 등) | 반려(`REJECT_SALES`), 멱등 충돌(409), 권한 부족(403), 페이로드 오류(400) | `data` 없음 (로더가 Firestore에서 조회) |
| 2 | 출하 | `src/app/api/logistics/shipments/route.ts` | `shipment.created` | `txResult.shipmentId` | 트랜잭션 커밋 성공 및 non-idempotent 신규 출하 | 멱등 재생(`idempotent: true`), 키 재사용(409), 입력 오류(400), 트랜잭션 에러(500) | `id`, `shipment_no`, `sales_order_id`, `sales_order_no`, `client_id`, `client_name`, `status`, `total_amount` |
| 3 | 재고 (데스크톱) | `src/app/api/inventory/transactions/route.ts` | `inventory.adjusted` | `txLogRef.id` | 트랜잭션 커밋 성공 및 `txType && diff > 0` | 멱등 재생(`isDuplicate`), `diff === 0`(수량 동일), 재고 부족, 권한 오류 | `id`, `list_id`, `item_id`, `sku_code`, `item_name`, `type`, `quantity`, `previous_quantity`, `new_quantity`, `reason_code`, `source: 'desktop'` |
| 4 | 재고 (모바일) | `src/app/api/inventory/stock-adjust/route.ts` | `inventory.adjusted` | `txRef.id` | 트랜잭션 커밋 성공 | `NOT_FOUND`(404), 음수 재고 방지 차단(400), 권한 오류(403) | `id`, `list_id`, `item_id`, `sku_code`, `item_name`, `type`, `quantity`, `previous_quantity`, `new_quantity`, `reason_code`, `source: 'mobile'` |
| 5 | 결재 | `src/services/approval/approvalProcessing.ts` | `approval.completed` | `${targetCol}/${docId}` | 단순 결재/마지막 단계/합의 단계 `COMPLETED` 공지 생성 또는 `Workflow_Docs` `COMPLETED` 상태 반환 | 단계 진행(`STEP_ADVANCE`), 합의 일부 승인(`stepDone: false`), 반려(`REJECTED`), 예약(`RESERVE`), `ALREADY_COMPLETED`, Workflow 중간 단계 | `object: 'approval'`, `id: docId`, `collection: targetCol`, `status` |
| 6 | 세금계산서 | `src/app/api/finance/tax/route.ts` | `tax_invoice.registered` | `invoiceRef.id` | 배치 커밋 성공 직후 (응답 직전) | 마감월 잠금(409), 필수값 누락(400), 권한 부족(403) | `id`, `type`, `date`, `client_id`, `client_name`, `supply_amount`, `tax_amount`, `status: 'ISSUE_PENDING'`, `nts_transmitted: false` |

---

## 2. 변형 입력 테스트 목록

### 1) 수주 (`src/app/api/trade/pipeline/route.webhook.test.ts`)
- `승인 성공 → emitWebhook 1회 (cc, type, orderId)`
- `반려(REJECT_SALES) → emitWebhook 0회`
- `멱등 충돌 409 → emitWebhook 0회`
- `권한 없음 403 → emitWebhook 0회`
- `잘못된 페이로드 400 → emitWebhook 0회`

### 2) 출하 (`src/app/api/logistics/shipments/route.webhook.test.ts`)
- `출하 성공 → emitWebhook 1회이고 data 키가 정확하다`
- `같은 키·같은 본문 재생 → emitWebhook 0회`
- `키 재사용 409 → emitWebhook 0회 (Firestore 쓰기 0회)`
- `잘못된 요청 400 → emitWebhook 0회 (Firestore 쓰기 0회)`
- `트랜잭션 throw → emitWebhook 0회`

### 3) 재고 데스크톱 (`src/app/api/inventory/transactions/route.webhook.test.ts`)
- `성공(diff > 0) → emitWebhook 1회 (source desktop)`
- `중복 멱등 재생 → emitWebhook 0회`
- `같은 수량 지정 (diff = 0) → emitWebhook 0회`
- `재고 부족 실패 → emitWebhook 0회 (쓰기 0회)`

### 4) 재고 모바일 (`src/app/api/inventory/stock-adjust/route.webhook.test.ts`)
- `성공 → emitWebhook 1회 (source: mobile)`
- `NOT_FOUND 오류 시 → emitWebhook 0회 (Firestore 쓰기 0회)`
- `음수 재고 방지 차단 시 → emitWebhook 0회 (Firestore 쓰기 0회)`

### 5) 결재 (`src/services/approval/approvalProcessing.webhook.test.ts`)
- `1. 단순 승인 → emitWebhook 1회`
- `2. 마지막 단계 승인 → emitWebhook 1회`
- `3. 합의(병렬) 마지막 단계 완료 → 2차 승인 시 1회, 1차(일부) 승인 시 0회`
- `4. 단계 진행(중간 단계) → emitWebhook 0회`
- `5. 반려 → emitWebhook 0회`
- `6. 예약(RESERVE) → emitWebhook 0회`
- `7. ALREADY_COMPLETED → emitWebhook 0회`
- `8. Workflow_Docs 완료 1회 vs 중간 0회`

### 6) 세금계산서 (`src/app/api/finance/tax/route.webhook.test.ts`)
- `1. 매출 세금계산서 등록 성공 → emitWebhook 1회 (data 키 정확)`
- `2. 매입 세금계산서 등록 성공 → emitWebhook 1회 (data 키 정확)`
- `3. 마감월 오류 409 → emitWebhook 0회 (Firestore 커밋 0회)`
- `4. 필수값 누락 400 → emitWebhook 0회 (Firestore 커밋 0회)`

---

## 3. verify 실행 결과 (끝 10줄)

```
Test Files  55 passed (55)
     Tests  324 passed (324)
  Start at  16:29:21
  Duration  6.37s (transform 5.37s, setup 0ms, import 59.62s, tests 2.12s, environment 9ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
