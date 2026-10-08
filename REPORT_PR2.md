# REPORT_PR2 — 구매요청서 API (작성·상신·조회·취소)

## 1. 작업 번호별 대비 표

| 작업 번호 | 계약 내용 | 구현 내용 및 상태 | 관련 파일 |
|---|---|---|---|
| Task 1 | `POST` (로그인·승인된 사용자): 스키마 검증 → 품목이 `listCompanyItems`에 실존 확인 (없으면 400, 이름 서버 값 덮어쓰기) → `generateDocNumber('PR')` → DRAFT 문서, `branch_uid:docBranchUid({actor})`. 멱등키 헤더 필수, 문서 ID=`PR_{key}` | 구현 완료 (멱등키 검증, 품목 검증, 이름 덮어쓰기, 채번, 지점 격리 DRAFT 생성) | `src/app/api/trade/purchase-requests/route.ts`, `src/services/purchase/requisitionService.ts` |
| Task 2 | `PATCH [id]`: 본인 DRAFT 만 수정, `DELETE` → `CANCELED` (DRAFT 본인, 또는 `canManageWarehouse`가 APPROVED 취소) | 구현 완료 (타인 403, 상신 후 수정 409 방어, 본인 DRAFT 및 관리자 APPROVED 취소 지원) | `src/app/api/trade/purchase-requests/[id]/route.ts`, `src/services/purchase/requisitionService.ts` |
| Task 3 | `POST [id]/submit`: DRAFT 확인 → `checkModuleEntitlement(cc,'approval')` 미구독 시 409 `APPROVAL_MODULE_REQUIRED` → `submit_seq+1` tx 로 증가 후 `approvalService.createRequest` 호출 → `approval_id`, `status:'PENDING_APPROVAL'` 기록. 서비스 duplicate 시 해당 id 로 복구 | 구현 완료 (미구독 409 쓰기 0, tx 통한 submit_seq 증가, 결재 실패 시 DRAFT 유지, 중복 호출 멱등 복구) | `src/app/api/trade/purchase-requests/[id]/submit/route.ts`, `src/services/purchase/requisitionSubmit.ts` |
| Task 4 | `GET`: 본인 건 + (`canManageWarehouse` 이면) 지점 범위 전체, `orderBy created_at desc limit 100`, 상신된 건은 `approval_id` 모아 `getAll` 로 읽고 `effectiveStatus` 로 상태 계산 (쓰기 없음) | 구현 완료 (권한별 메모리 필터링, Approvals 배치 조회 및 순수 함수 `deriveEffectiveStatus` 상태 파생) | `src/app/api/trade/purchase-requests/route.ts`, `src/app/api/trade/purchase-requests/[id]/route.ts`, `src/services/purchase/requisitionQuery.ts` |

## 2. 변형 입력 테스트 목록

- **타인 DRAFT 수정·삭제·상신 시도 (403)**
  - `타인 DRAFT 수정 시 403, 상신 후 수정 시 409` (`requisitionService.test.ts`)
  - `타인 DRAFT 수정 시도 시 403 거절 및 쓰기 0` (`[id]/route.test.ts`)
  - `타인 DRAFT 삭제 시도 시 403 거절 및 쓰기 0` (`[id]/route.test.ts`)
  - `타인 DRAFT 상신 시도 시 403 거절 및 쓰기 0` (`[id]/submit/route.test.ts`)
- **상신 후 PATCH (409)**
  - `상신 후(status !== DRAFT) PATCH 시도 시 409 거절 및 쓰기 0` (`[id]/route.test.ts`)
- **상신 2회 호출 (같은 approval_id, 결재 문서 1개)**
  - `상신 2회 호출 시 같은 approval_id 반환 및 결재 문서 중복 생성 차단` (`[id]/submit/route.test.ts`)
- **결재 모듈 미구독 (409, 쓰기 0)**
  - `전자결재 모듈 미구독 시 409 APPROVAL_MODULE_REQUIRED 거절 및 쓰기 0` (`[id]/submit/route.test.ts`)
- **존재하지 않는 item_id / 삭제된 품목 (400, 쓰기 0)**
  - `존재하지 않는 품목 및 삭제된 품목은 400 RequisitionError를 던진다` (`requisitionService.test.ts`)
  - `미존재 item_id 시 400 에러 및 쓰기 0` (`route.test.ts`)
- **클라이언트가 status·approval_id·branch_uid·created_by 주입**
  - `클라이언트가 status, approval_id, branch_uid 주입 시도해도 서버 기본값 유지` (`route.test.ts`)
- **결재선 검증 실패 (서비스 거절 시 DRAFT 유지, 쓰기 0)**
  - `결재선 검증 실패(서비스가 거절) 시 DRAFT 유지` (`[id]/submit/route.test.ts`)
- **목록: 타 지점·타인 건 비노출, 결재 문서 삭제 건 APPROVAL_MISSING**
  - `일반 사용자 조회 시 본인 건만 필터링되며 DB 쓰기 0` (`route.test.ts`)
  - `결재 문서 삭제 시 APPROVAL_MISSING 파생` (`route.test.ts`)
  - `결재 상태를 정확히 파생하고 누락 시 APPROVAL_MISSING 반환` (`requisitionService.test.ts`)
- **상신 도중 결재 생성 실패 → DRAFT 로 남고 submit_seq 만 증가**
  - `상신 도중 결재 생성 실패 시 DRAFT로 남고 submit_seq만 증가` (`[id]/submit/route.test.ts`)

## 3. 분할된 parts 파일 목록 (200줄 제한 엄수)

- `src/services/purchase/requisitionTypes.ts` (94줄): Zod 스키마, 타입, `deriveEffectiveStatus`, `RequisitionError`
- `src/services/purchase/requisitionSubmit.ts` (77줄): `submitPurchaseRequest` 결재 상신 트랜잭션 및 로직
- `src/services/purchase/requisitionQuery.ts` (95줄): `getPurchaseRequests`, `getPurchaseRequestById` 조회 및 지점 스코프 필터링
- `src/services/purchase/requisitionService.ts` (159줄): `createPurchaseRequest`, `updatePurchaseRequest`, `cancelPurchaseRequest`, 통합 re-export

## 4. verify 실행 결과 끝 10줄

```
Test Files  35 passed (35)
Tests  226 passed (226)

[i18n-checker] Currently registered translation keys count: 7114
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (53) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (661) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
