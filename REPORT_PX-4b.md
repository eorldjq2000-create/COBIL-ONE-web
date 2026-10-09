# PX-4b 택배 송장 발행 (P4) 작업 완료 보고서 (Attempt 3)

## 1. 수정한 파일 목록 (`owns` 대조)
- `src/services/logistics/parcelIssue.ts` (Attempt 3: PENDING 남아있으면 2분 내 202, 197줄)
- `src/services/logistics/parcelIssueFinalize.ts` (Attempt 3: issue_ref 기본값 null 보장으로 undefined 방지, 195줄)
- `src/services/logistics/parcelIssue.review.test.ts` (Attempt 3: K1 202 만료 정책 126초 반영, 192줄)
- `src/services/logistics/parcelIssue.review3.test.ts` (Attempt 3 신규: A, B-1~5 계약 시험 10건, 200줄)
- `src/app/api/logistics/parcel/issue/route.review3.test.ts` (Attempt 3 신규: 429 Retry-After 헤더 시험 1건, 75줄)
- `src/services/logistics/testing/parcelStrictDb.ts` (Attempt 3 신규: 공용 엄격 목 DB, 147줄)
- `REPORT_PX-4b.md` (Attempt 3 결과 보고서)

모든 수정/생성 파일이 `owns` 목록 내에 정확히 부합하며, 200줄 이하 제한(`line-guard.mjs`) 및 라인당 180자 제한을 100% 준수합니다.

---

## 2. waybillWrite.ts 바뀐 줄 (diff 3줄)

```diff
--- a/src/lib/logistics/waybill/waybillWrite.ts
+++ b/src/lib/logistics/waybill/waybillWrite.ts
@@ -41,6 +41,7 @@ export interface AttachInput {
   carrier_code: CarrierCode;
   tracking_number: string;
   boxes: number;
+  issued_via?: string; issue_id?: string; issue_ref?: string; issue_env?: string;
 }
@@ -72,13 +73,14 @@ export function prepareAttachWaybill(
-  const newRecord: WaybillRecord = {
+  const newRecord: WaybillRecord & Record<string, any> = {
     carrier_code: input.carrier_code,
     tracking_number: normalizedNo,
     boxes: input.boxes,
     added_at: now,
     added_by: uid,
     status: 'REGISTERED',
+    ...(input.issued_via && { issued_via: input.issued_via, issue_id: input.issue_id, issue_ref: input.issue_ref, issue_env: input.issue_env }),
   };
```

---

## 3. verify 실제 실행 결과 (끝 10줄)

```
Test Files  87 passed (87)
Tests  635 passed (635)
Start at  08:30:18
Duration  18.74s (transform 33.24s, setup 0ms, import 147.80s, tests 2.83s, environment 17ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
Exit Code: 0
```

---

## 4. 핵심 구현 및 검증 내역 (Attempt 3 / Opus 재검수 반영)
- **A 202 조건 (치명 결함 해결)**:
  - 첫 요청이 업체 호출 중(Promise hold)일 때 동일 키 재요청 시 즉시 `202 { state: 'IN_PROGRESS' }` 반환.
  - 이중 클릭 재요청이 업체 호출 중인 박스를 `CALL_INTERRUPTED`로 덮어쓰던 문제를 방지하기 위해 `results.some(r => r.state === 'PENDING') && (nowMs - log.created_at < 120000)` 조건 적용.
  - 첫 요청 완료 후 `ISSUED` 1건 정상 저장 및 카운터(`parcel_issue_pending: 0`, `in_flight: 0`) 정상 복귀 단언 검증 통과.
  - PARTIAL(박스 1 ISSUED, 박스 2 PENDING) 2분 내 재요청 시 202 반환 검증.
- **B 빠진 계약 시험 (`parcelIssue.review3.test.ts` & `route.review3.test.ts`)**:
  - ① box2 `call_started_at`+PENDING 상태에서 budget 초과, limit 초과, providerCtx 예외 주입 시 `UNKNOWN(CALL_INTERRUPTED)`, 환불 쓰기 0건, 원장 `PROCESSING` 유지 검증 (3건 통과).
  - ② box2 차감 트랜잭션 일반 예외 발생 후 60초 뒤 202 반환, 200초 뒤 이어받아 두 박스 모두 `ISSUED`, 원장 2건 `COMPLETED`, 박스당 업체 호출 각 1회 검증 통과.
  - ③ 차감 경합 402 발생 시 동일 키 재요청도 402(`INSUFFICIENT_COINS`) 재생 검증 통과.
  - ④ K6: `buildProviderContext` 예외 및 `checkParcelLimit` 호출 전 예외 발생 시 `FAILED`, 환불 1회 검증 통과.
  - ⑤ 동일 `issue_id` 재성공 시 `ISSUED` 유지, 원장 `COMPLETED` 전이, `succeeded` +1 카운트 검증 통과.
  - ⑥ route: 429 응답 시 `Retry-After` 헤더(숫자 초) 정상 반환 검증 통과.
- **C 엄격 목 공용화 (`parcelStrictDb.ts`)**:
  - `'where' in ref`, `typeof ... === 'function'` 분기 전면 제거.
  - `assertNoUndefined`를 통해 set/update에 `undefined` 주입 시 SDK와 동일하게 즉시 예외 발생.
  - 중첩 필드 및 `FieldValue.increment` 해석 로직을 탑재하여 `UsageMonthly` 카운터 갱신 무결성 보장.
- **금지어 및 카운터 불변식 검증**:
  - `typeof [A-Za-z_.]+ === .function.` 0건
  - `data?.()` 0건
  - `in_flight ... ±= 1` / `parcel_issue_pending ... ±= 1` 0건
  - `FieldValue.increment(-?1)` 0건
  - 전체 게이트 100% exit 0 통과 확인 완료.
