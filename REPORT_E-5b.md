# REPORT: E-5b 거래처 EDI 발주(850) 수주 확정(F8) 구현 완료

## 1. 개요 및 결과
- **결과**: 전체 완료 (Exit code: 0)
- **작업 내용**:
  1. `src/services/sales.service.ts`: `options.external_ref` 지원 (+1줄), 수주 본체 `external_ref` 조건부 탑재 (+1줄), 멱등 로그 `order_id` 추가 (+1줄), `scm.schema.ts` 무수정(공개 API 노출 0).
  2. `src/services/scm/edi/inboundConfirm.ts`: `confirmInbound850` 구현 (트랜잭션 A 리스 점유, ②′ 멱등 로그 사전 조회 복구, ② 기존 `SalesService.createOrder` 재사용 및 Idempotency collision 복구, 트랜잭션 B `CONFIRMED` 전이 및 리스 해제).
  3. `src/app/api/scm/edi/documents/[id]/confirm/route.ts`: POST 핸들러, `Idempotency-Key` 검증(400), 권한 W 검증(403), `{ error, code }` 에러 규격 준수.
  4. 테스트 작성:
     - `src/services/sales.service.edi.test.ts`: `external_ref` 옵션 및 멱등 로그 `order_id` 검증, 기존 호출 회귀 0 검증.
     - `src/services/scm/edi/inboundConfirm.test.ts`: 동시 확정 409 `CONFIRM_IN_PROGRESS`, 충돌 복구, 리스 만료 복구(가짜 시계 ⓐ/ⓑ/ⓒ), 업무 오류 롤백(DRAFTED), 미연결 줄 409 `LINES_UNMAPPED`, 파트너 `client_id` 강제, 타 회사 격리 404, 지점 격리 403.
     - `src/app/api/scm/edi/documents/[id]/confirm/route.test.ts`: HTTP 라우트 멱등 키 검증, 권한 검증, 정상 확정 200, 에러 형식 검증.

## 2. 수정한 파일 목록 (`owns` 대조)
- `src/services/sales.service.ts` (기존 파일 최소 수정: +4줄, 177줄)
- `src/services/sales.service.edi.test.ts` (신규 파일: 110줄)
- `src/services/scm/edi/inboundConfirm.ts` (신규 파일: 168줄)
- `src/services/scm/edi/inboundConfirm.test.ts` (신규 파일: 192줄)
- `src/app/api/scm/edi/documents/[id]/confirm/route.ts` (신규 파일: 45줄)
- `src/app/api/scm/edi/documents/[id]/confirm/route.test.ts` (신규 파일: 115줄)
- `REPORT_E-5b.md` (신규 보고서)
*전체 파일 200줄 이하 원칙 준수 확인.*

## 3. `src/services/sales.service.ts` 변경 내용
```diff
--- a/src/services/sales.service.ts
+++ b/src/services/sales.service.ts
@@ -58,7 +58,10 @@ export class SalesService {
   static async createOrder(
     company_code: string, payload: SalesOrderPayload & { credit_override?: CreditOverridePayload },
     uid: string, roleOrUser: string | UserRankContext,
-    options?: { credit_override?: CreditOverridePayload; userData?: UserRankContext }
+    options?: {
+      credit_override?: CreditOverridePayload; userData?: UserRankContext;
+      external_ref?: { type: 'EDI_850'; doc_id: string; partner_id: string; po_number: string };
+    }
   ) {
     const userAuth: UserRankContext =
       typeof roleOrUser === 'string' ? (options?.userData ?? { role: roleOrUser }) : roleOrUser;
@@ -153,6 +156,7 @@ export class SalesService {
         ...(payload.memo ? { memo: payload.memo } : {}),
         ...(payload.supply_date ? { supply_date: payload.supply_date } : {}),
         ...(creditOverrideRecord ? { credit_override: creditOverrideRecord } : {}),
+        ...(options?.external_ref ? { external_ref: options.external_ref } : {}),
         items: itemsToSave, supply_amount: totalSupplyAmount, vat: totalVat,
         total_amount: totalOrderAmount, schema_version: 2,
         status: needsPriceApproval ? 'PENDING_PRICE_APPROVAL' : 'PENDING',
@@ -163,6 +167,7 @@ export class SalesService {
       // 6. 멱등성 로그 기록
       transaction.set(idempotencyRef, {
         action: 'CREATE_SALES_ORDER',
+        order_id: orderRef.id,
         created_at: FieldValue.serverTimestamp(),
         created_by: uid,
       });
```

## 4. `verify` 실행 결과 및 마지막 10줄
명령:
`node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/view-inline-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/services/sales.service.ts src/services/sales.service.edi.test.ts src/services/scm/edi/inboundConfirm.ts src/services/scm/edi/inboundConfirm.test.ts "src/app/api/scm/edi/documents/[id]/confirm/route.ts" "src/app/api/scm/edi/documents/[id]/confirm/route.test.ts" && npx vitest run src/services/sales src/services/scm/edi src/app/api/scm/edi src/app/api/sales && node scripts/harness/line-guard.mjs && node -e "const s=require('fs').readFileSync('src/validators/scm.schema.ts','utf8');if(/external_ref/.test(s)){console.error('external_ref 가 공개 수주 zod 에 들어감');process.exit(1)}console.log('OK')"`

출력 마지막 10줄 (Exit code: 0):
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-5b

 Test Files  89 passed (89)
      Tests  496 passed (496)
   Start at  05:47:51
   Duration  22.28s (transform 19.93s, setup 0ms, import 205.80s, tests 7.18s, environment 15ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 범위 밖 미변경 사항
- `src/validators/scm.schema.ts`: 읽기 전용 유지 (공개 Zod 스키마에 `external_ref` 미포함 검증 OK).
- `PLAN.md`: 커밋 대상에서 제외.
