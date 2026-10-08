# REPORT PR5 — 구매요청서·RFQ 화면

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 명세 | 구현 파일 및 세부 사항 | 상태 |
|---|---|---|---|
| **Task 1** | `requisition.logic.ts`: 폼 검증(PR1 스키마 재사용), 상태 배지 키 매핑, `copyForResubmit(pr)`(반려 건 복사 시 `status`/`approval_id` 제거), `canSubmit/canCancel(pr, role)` | `src/app/[lang]/orders/request/components/requisition.logic.ts`<br>`src/app/[lang]/orders/request/components/requisition.logic.test.ts` (17개 테스트 통과) | 완료 |
| **Task 2** | `rfqPanel.logic.ts`: 비교표 행 모델(PR1 `compareQuotes` 결과→열/행), 최저가·미완료 표시, 낙찰 버튼 활성 조건, 사유 입력 필요 여부 | `src/app/[lang]/orders/purchase-orders/components/rfqPanel.logic.ts`<br>`src/app/[lang]/orders/purchase-orders/components/rfqPanel.logic.test.ts` (7개 테스트 통과) | 완료 |
| **Task 3** | 요청서 화면: 목록·작성(품목은 마스터 품목 검색)·상신·취소·반려 복사. 결재는 전자결재함 링크 안내. `SubscriptionGuard feature="purchase"` 적용 | `src/app/[lang]/orders/request/page.tsx`<br>`src/app/[lang]/orders/request/components/RequisitionContent.tsx`<br>`src/app/[lang]/orders/request/components/RequisitionFormModal.tsx`<br>`src/app/[lang]/orders/request/components/useRequisitions.ts` | 완료 |
| **Task 4** | RFQ 패널: `canManageWarehouse` 일 때만 노출, 승인된 요청서 선택→거래처 다중선택(`useClientsData`)→RFQ 생성→벤더별 견적 입력 모달→비교표→낙찰(최저가 아니면 사유 필수). 낙찰 성공 시 PO 번호 토스트와 발주 목록 새로고침 | `src/app/[lang]/orders/purchase-orders/components/PurchaseOrdersContent.tsx` (110줄, ≤196줄 유지)<br>`src/app/[lang]/orders/purchase-orders/components/RfqPanel.tsx`<br>`src/app/[lang]/orders/purchase-orders/components/RfqCompareTable.tsx`<br>`src/app/[lang]/orders/purchase-orders/components/RfqCreateModal.tsx`<br>`src/app/[lang]/orders/purchase-orders/components/QuoteEntryModal.tsx`<br>`src/app/[lang]/orders/purchase-orders/components/useRfqs.ts` | 완료 |
| **Task 5** | 전 문구 `t('한글 리터럴')` + 4개 로케일 키. 컴포넌트당 200줄 이내 | `src/locales/{ko,en,ja,zh}.json` 신규 키 79개 추가, `check-i18n` 및 `line-guard` (28개 기준선 불변) 통과 | 완료 |

## 2. 변형 입력 테스트 목록

### `requisition.logic.test.ts` (17개 테스트)
- 변형 입력 폼 검증 (validateRequisitionForm):
  - 빈 폼 입력 시 실패해야 한다
  - 품목이 0개인 경우 실패해야 한다
  - 품목이 51개인 경우(50개 초과) 실패해야 한다
  - 수량이 0인 경우 실패해야 한다
  - 수량이 소수인 경우 실패해야 한다
  - 수량이 문자열인 경우 실패해야 한다
  - needed_by가 과거 날짜인 경우 실패해야 한다
  - 유효한 입력일 경우 통과해야 한다
- 반려 건 복사 (copyForResubmit):
  - 복사 시 status, approval_id, id, pr_number 등이 제거되어야 한다
- 상태별 버튼 활성 매트릭스 (본인/타인/구매담당):
  - 본인: DRAFT는 상신 및 취소 가능
  - 본인: PENDING_APPROVAL은 상신 불가, 취소 가능
  - 본인: APPROVED는 상신 불가, 취소 불가(구매담당자만 가능)
  - 본인: AWARDED 또는 CANCELED는 상신/취소 불가
  - 타인: 모든 상태에서 상신 및 취소 불가
  - 구매담당: 타인 문서의 DRAFT는 상신 불가하지만 취소는 가능
  - 구매담당: APPROVED/RFQ_OPEN 상태도 취소 가능, AWARDED는 취소 불가
- 상태 배지 매핑 (getRequisitionStatusBadge):
  - 각 상태별 라벨과 스타일 클래스를 반환해야 한다

### `rfqPanel.logic.test.ts` (7개 테스트)
- 견적 0건 비교표 모델
- 벤더 1곳만 입력 및 미완료 벤더
- 동률(Tie) 시 사전순 선정 및 타 벤더 사유 필요
- 낙찰 사유 검증 및 상태/날짜 검증 (canAwardVendor)
  - 사유 부족 (4자)
  - 사유 충족 (5자 이상)
  - 과거 날짜
  - RFQ 상태 미오픈
- 사유 유효성 검사 (validateAwardReason)

## 3. verify 끝 10줄

```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (54) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (649) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
