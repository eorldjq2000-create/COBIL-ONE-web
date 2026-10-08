# REPORT_WY2: 운송장 부착·삭제 라우트

## 1. 작업 번호별 대비 표

| 작업 항목 | 계약 요구사항 | 구현 내용 및 검증 결과 |
|---|---|---|
| **작업 1** | `POST`(부착) / `DELETE ?tracking_number=`(삭제) 엔드포인트 제공. 권한은 deliver와 동일(`master`/`admin` 또는 `canManageWarehouse`), 지점은 `validateOrderBranchPermission`. | `POST`, `DELETE` 라우트 핸들러 구현 완료. `verifyUser`, `checkWritePermission('canManageWarehouse')`, `validateOrderBranchPermission` 권한 체계 검증 및 미인가 시 403 거부. |
| **작업 2** | 트랜잭션: 문서 존재·상태 확인(READY/SHIPPED/PARTIAL_SHIPPED 허용, CANCELED/DELIVERED는 409) → 교차 문서 중복 검사(`Shipments where tracking_numbers array-contains n`, 타 문서 존재 시 409 `DUPLICATE_TRACKING`) → `mergeWaybills`/`removeWaybill` → `syncPrimary` 필드 + `tracking_status`(번호 있으면 `REGISTERED`, 전부 삭제 시 `NONE`), `tracking_source:'manual'`, `updated_at/updated_by`를 `tx.set(..., {merge: true})`. `status`·`status_history`는 불변. 동일 번호 재전송은 200 `{idempotent: true}`·쓰기 0회. | `db.runTransaction` 내 읽기 선행(Read-before-write) 보장. `assertWaybillStatusAllowed`로 상태 검증, 교차 문서 중복 시 409 반환, 중복 번호 재전송 시 멱등 200 반환. `status`/`status_history`/`invoice_no` 보존. |
| **작업 3** | 에러 형식은 deliver와 동일(4xx 코드 유지, 5xx `apiError`). | 4xx 응답 시 원본 메시지 및 에러 코드 유지, 5xx 시 `apiError`를 통한 안전한 마스킹 및 Sentry 로깅. 에러 누출 린트(94건 유지) 준수. |

## 2. 변형 입력 테스트 목록

### `src/lib/logistics/waybill/waybillWrite.test.ts` (6 tests)
1. `READY, SHIPPED, PARTIAL_SHIPPED 상태는 허용된다`
2. `CANCELED, DELIVERED 상태는 409 INVALID_STATUS 에러를 던진다`
3. `다른 출하서에 동일 운송장이 있으면 409 DUPLICATE_TRACKING 에러를 던진다`
4. `동일 출하서이거나 결과가 없으면 통과한다`
5. `새 운송장 부착 시 updateData를 구성하고 invoice_no는 덮어쓰지 않는다`
6. `이미 등록된 동일 운송장 번호는 idempotent: true를 반환한다`
7. `운송장이 이미 20개면 400 MAX_WAYBILLS_EXCEEDED 에러를 던진다`
8. `다중 운송장 중 1건 삭제 시 나머지 운송장으로 primary가 동기화된다`
9. `마지막 운송장 삭제 시 tracking_status가 NONE으로 전이된다`
10. `존재하지 않는 운송장 번호 삭제 시 404 NOT_FOUND 에러를 던진다`

### `src/app/api/logistics/shipments/[id]/waybill/route.test.ts` (12 tests)
1. `본문 없음/JSON 아님 시 400 및 쓰기 0회`
2. `번호 7자·공백·한글 등 비정형 400 및 쓰기 0회`
3. `공백·하이픈 포함 유효 번호 정규화 성공 및 알 수 없는 carrier는 ETC 처리`
4. `boxes 0 또는 문자열 시 400 및 쓰기 0회`
5. `존재하지 않는 id 시 404 NOT_FOUND 및 쓰기 0회`
6. `READY, SHIPPED, PARTIAL_SHIPPED 상태 성공 및 invoice_no 보존`
7. `CANCELED, DELIVERED 상태 409 및 쓰기 0회`
8. `다른 출하서와 번호 중복 시 409 DUPLICATE_TRACKING 및 쓰기 0회`
9. `같은 문서 같은 번호 재전송 시 200 idempotent 및 쓰기 0회`
10. `21번째 운송장 부착 시 400 에러 및 쓰기 0회`
11. `타 지점 문서 접근 및 권한 없음 시 403 및 쓰기 0회`
12. `DELETE: 없는 번호 404 및 쓰기 0회, 마지막 번호 삭제 시 NONE 전이`

> 모든 거부 케이스에서 `tx.set`/`tx.update` 쓰기 0회 단언 통과.

## 3. verify 끝 10줄

```text
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
