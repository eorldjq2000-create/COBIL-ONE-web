# IV6 발주 요청 처리 구현 보고서

## 1. 구현 대비표 (항목 1~7)

| 항목 | 요구사항 | 구현 상태 | 관련 파일 |
|---|---|---|---|
| 1 | `GET /api/inventory/orders/requests` status 쿼리 및 정렬: 생략 시 created_at desc 100건, status 지정 시 where 100건 후 메모리 내림차순 정렬, 비허용 status 400 | 구현 완료 | `src/app/api/inventory/orders/requests/route.ts` |
| 2 | 관리자가 아니면 본인 요청(`created_by === uid`)만 필터링 반환. 규격 응답 포맷 준수 | 구현 완료 | `src/app/api/inventory/orders/requests/route.ts` |
| 3 | `PATCH /api/inventory/orders/requests/[id]` 존재하지 않는 문서 404, 비허용 action 400 | 구현 완료 | `src/app/api/inventory/orders/requests/[id]/route.ts` |
| 4 | `reject`: 관리자만(비관리자 403). 원자적 트랜잭션(PENDING 확인, 아니면 409 NOT_PENDING). REJECTED 상태 및 사유(≤200자), rejected_by, rejected_at 기록 | 구현 완료 | `src/app/api/inventory/orders/requests/[id]/route.ts` |
| 5 | `cancel`: 본인 또는 관리자(아니면 403). 트랜잭션 동일, PENDING만 CANCELED로 갱신 | 구현 완료 | `src/app/api/inventory/orders/requests/[id]/route.ts` |
| 6 | `convert`: 관리자 권한 확인, vendorId/Clients 실존(is_deleted 확인) 검증 400, expectedDate 형식 검증 400, 수량 정수 검증 400 INVALID_QUANTITY, listCompanyItems 서버 단가 Math.round 및 품목 조회 실패 400. 선점 트랜잭션(PENDING 선점, 10분 경과 stale 선점, CONVERT_IN_PROGRESS 409, 이미 CONVERTED 시 200 idempotent poId). 선점 성공 후 `PurchaseService.createOrder` 단일 호출. 충돌 시 409 CONVERT_UNCERTAIN(CONVERTING 유지), 기타 실패 시 PENDING 복귀 | 구현 완료 | `src/lib/inventory/orderRequestConvert.ts`, `src/app/api/inventory/orders/requests/[id]/route.ts` |
| 7 | `OrderRequestsPanel.tsx` 및 `PurchaseOrdersContent.tsx` 탭 연결: 발주 요청 탭, 상태 필터(기본 PENDING), 품목·수량·요청자·참고용 거래처 메모·KST 요청일 표시. 관리자 발주 전환 모달(useClientsData 거래처 목록, KST +7일 기본값) 및 거절 모달. 본인 요청 취소 기능. 모달 포털(ModalPortal) 규칙 준수. 4개 로케일(ko, en, ja, zh) 등록 | 구현 완료 | `src/app/[lang]/orders/purchase-orders/components/OrderRequestsPanel.tsx`, `src/app/[lang]/orders/purchase-orders/components/PurchaseOrdersContent.tsx`, `src/locales/*.json` |

## 2. 테스트 목록

### `src/app/api/inventory/orders/requests/route.test.ts`
- `rejects unauthenticated request with 401`
- `ignores query company code and uses auth company_code`
- `returns all requests for admin`
- `returns only own requests for non-admin`
- `filters by status and performs in-memory descending sort`
- `returns 400 for disallowed status`

### `src/app/api/inventory/orders/requests/[id]/route.test.ts`
- `rejects invalid action with 400 and not found with 404`
- `handles reject: 200 for admin, 403 non-admin, 409 not-pending with 0 writes`
- `handles cancel: 200 for creator, 403 for other non-admin`
- `handles convert: normal converts with createOrder call, server price Math.round, branch`
- `validates vendor (missing / is_deleted) with 400 and zero writes`
- `validates quantity (0, 1.5, abc) and price missing with 400`
- `handles already CONVERTED (idempotent, 0 createOrder)`
- `handles CONVERTING: recent 409, 11m ago re-preempts with same convert_key`
- `handles collision (409 CONVERT_UNCERTAIN) and failure (reverts to PENDING)`

## 3. Verify 실행 결과 (끝 10줄)

```
[i18n-checker] Currently registered translation keys count: 6819
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (96) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (660) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
