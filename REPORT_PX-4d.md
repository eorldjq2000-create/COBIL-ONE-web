# REPORT: PX-4d — 택배 발행 취소(P6)와 취소 정리

## 1. 수정한 파일 목록 (owns 대조)
- `src/services/logistics/parcelCancelApply.ts` (신규 생성, 한 트랜잭션 내 취소 결과 적용, 카운터/환불/로그 갱신)
- `src/services/logistics/parcelCancelApply.test.ts` (신규 생성, 단위 테스트 5건 통과)
- `src/services/logistics/parcelCancel.ts` (신규 생성, cancelIssue 오케스트레이션, 멱등성 및 2단계 트랜잭션)
- `src/services/logistics/parcelCancel.test.ts` (신규 생성, 정상/거부/불명/멱등/권한 테스트 7건 통과)
- `src/services/logistics/parcelResolve.ts` (수정, CANCEL_PENDING 분기 위임 3줄 추가)
- `src/services/logistics/parcelResolveCancel.ts` (신규 생성, CANCEL_PENDING 상태의 업체 lookup 및 확정/정리)
- `src/services/logistics/parcelResolveCancel.test.ts` (신규 생성, §11-27② 시나리오 테스트 4건 통과)
- `src/app/api/logistics/parcel/issues/[issueId]/cancel/route.ts` (신규 생성, POST 취소 엔드포인트)
- `src/app/api/logistics/parcel/issues/[issueId]/cancel/route.test.ts` (신규 생성, 엔드포인트 테스트 5건 통과)
- `src/app/api/logistics/parcel/cancel.concurrency.test.ts` (신규 생성, 취소 Tx2 vs resolve 경합 및 DELETE 차단 동시성 테스트 2건 통과)
- `src/app/api/logistics/shipments/[id]/waybill/route.ts` (수정, 업체 발행 송장 직접 DELETE 차단 3줄 추가)
- `src/app/api/logistics/shipments/[id]/waybill/route.useIssueCancel.test.ts` (신규 생성, USE_ISSUE_CANCEL 검증 3건 통과)
- `REPORT_PX-4d.md` (본 보고서)

## 2. waybill/route.ts 바뀐 줄 (diff)
```diff
@@ -134,6 +134,9 @@ export async function DELETE(
       validateOrderBranchPermission(shipData, caller.branch, caller.role, caller.rank);
       assertWaybillStatusAllowed(shipData);
 
+      const targetWb = (shipData.waybills || []).find((w: any) => (normalizeTrackingNo(w?.tracking_number) ?? w?.tracking_number?.toUpperCase()) === normalizedNo);
+      if (targetWb?.issued_via && targetWb.issued_via !== 'manual') throw err('업체 발행 송장은 발행 취소로 지워야 합니다.', 409, 'USE_ISSUE_CANCEL');
+
       const prepared = prepareDeleteWaybill(shipData, normalizedNo, caller.uid);
       tx.set(shipmentRef, prepared.updateData, { merge: true });
```
(git diff --numstat HEAD 기준: 3 additions, 0 deletions <= 4줄 허용치 준수)

## 3. verify 실제 출력 및 끝 10줄 (exit code: 0)
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
PASS view-inline guard: 0 violations found
[Portal Auth Points Gate] PASS (모든 검사 통과)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-px-4d

 Test Files  94 passed (94)
      Tests  662 passed (662)
   Start at  09:43:11
   Duration  7.35s (transform 7.26s, setup 0ms, import 59.00s, tests 2.50s, environment 15ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 미수행 항목
- 없음 (전체 항목 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
