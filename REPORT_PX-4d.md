# REPORT: PX-4d — 택배 발행 취소(P6)와 취소 정리 (Attempt 2)

## 1. 수정한 파일 목록 (owns 대조)
- `src/services/logistics/parcelCancelApply.ts` (조기 반환 시 PENDING 취소 로그 DONE 갱신 및 실제 전이 상태·rejectCode 반환)
- `src/services/logistics/parcelCancel.ts` (트랜잭션2 결과를 실제로 쓴 상태로만 응답, 업체 응답 객체/ok 검증 실패 시 불명 처리)
- `src/services/logistics/parcelResolve.ts` (CANCEL_PENDING 분기 위임 시 계약/컨텍스트/발행기를 준비하여 인자로 전달)
- `src/services/logistics/parcelResolveCancel.ts` (준비 로직 중복 및 존재 확인 분기·finalityMinutes 대체값 제거, 실제 트랜잭션 상태로 응답)
- `src/app/api/logistics/parcel/issues/[issueId]/cancel/route.ts` (INVALID_STATUS 에러 응답에 state 필드 포함)
- `src/services/logistics/parcelCancel.review2.test.ts` (신규 생성, 경합 사이 커밋·undefined 거부 엄격 목·대체값 grep 단언 등 8건 테스트 전체 통과)
- `src/app/api/logistics/shipments/[id]/waybill/route.ts` (업체 발행 송장 직접 DELETE 차단 409 USE_ISSUE_CANCEL 유지)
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
(git diff --numstat HEAD 대비: 0줄 / 기준 커밋 62b72394 대비: 3 additions, 0 deletions <= 4줄 허용치 준수)

## 3. verify 실제 출력 및 끝 10줄 (exit code: 0)
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
PASS view-inline guard: 0 violations found
[Portal Auth Points Gate] PASS (모든 검사 통과)

 Test Files  95 passed (95)
      Tests  670 passed (670)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 4. 미수행 항목
- 없음 (attempt 2 적대 검수 항목 A, B, C, D, E 전체 구현 및 검증 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
