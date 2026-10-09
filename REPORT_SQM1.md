# REPORT: SQM1 — 품질 불량 공급사 발주 정책

## 1. 개요 및 의사결정 (4대 의사결정 카드)
- **결정 (Decision)**: 수입검사 이력 기반 품질 불량 공급사 발주 시 기본 "본사 승인 필요" 정책 적용, 회사별 설정(경고만/본사 승인 필요/발주 차단) 지원, 수동 거래처 발주 차단 기능 추가, 표시된 발주의 본사(이사 이상) 승인 강제.
- **이유 (Reason)**: 기존에는 SQM 점수가 단순 배지로만 노출되어 실제 발주 및 승인 프로세스에 아무런 구속력이 없었음. 본사 차원의 위험 관리 및 부실 납품 방지를 위해 정책 기반 발주 통제 구현.
- **제약 (Constraint)**: 200줄 래칫 제한 준수, 트랜잭션 내 외부 조회 금지(트랜잭션 전 조회), 기존 테스트 수정/삭제 금지, error-leak 래칫 기준선 유지, i18n 전사 언어(ko/en/ja/zh) 동시 적용.
- **다음 확인 (Next Action)**: 운영 환경 배포 후 발주 생성 및 승인 플로우 모니터링.

---

## 2. 수정한 파일 목록 (owns 대조)
- `src/lib/scm/procurementPolicy.ts` (신규 생성)
- `src/lib/scm/procurementPolicy.test.ts` (신규 생성, 14개 테스트 통과)
- `src/app/api/scm/settings/procurement/route.ts` (신규 생성)
- `src/app/api/scm/settings/procurement/route.test.ts` (신규 생성, 4개 테스트 통과)
- `src/app/api/scm/clients/[id]/po-block/route.ts` (신규 생성)
- `src/app/api/scm/clients/[id]/po-block/route.test.ts` (신규 생성, 5개 테스트 통과)
- `src/services/purchase.service.ts` (수정, 175줄 유지)
- `src/services/purchase.service.sqm.test.ts` (신규 생성, 6개 테스트 통과)
- `src/app/api/scm/purchase-orders/approve/route.ts` (수정, 174줄 유지)
- `src/app/api/scm/purchase-orders/approve/route.sqm.test.ts` (신규 생성, 4개 테스트 통과)
- `src/components/settings/ProcurementPolicySection.tsx` (신규 생성, 115줄)
- `src/components/settings/tabs/WorkspaceTabContent.tsx` (수정, 95줄)
- `src/components/warehouse/clients/ClientsTable.tsx` (수정, 78줄)
- `src/hooks/clients/types.ts` (수정, 18줄)
- `src/components/SCM/table/PurchaseOrderRow.tsx` (수정, 191줄)
- `src/locales/ko.json` (수정, 9개 키 추가)
- `src/locales/en.json` (수정, 9개 키 추가)
- `src/locales/ja.json` (수정, 9개 키 추가)
- `src/locales/zh.json` (수정, 9개 키 추가)
- `REPORT_SQM1.md` (본 보고서)

※ `owns` 외 파일 변경 없음. 모든 파일 UTF-8 (BOM 없음) 검증 통과.

---

## 3. 항목별 세부 구현 내역
1. **procurementPolicy.ts**: `SqmPoPolicy` ('WARN' | 'APPROVAL' | 'BLOCK'), `getSqmPoPolicy` (기본값 APPROVAL), `decideSqmGuard` (수동 차단 최우선 BLOCK, 정책별 BLOCK/FLAG/NONE 분기). 14개 조합 단위 테스트 완료.
2. **설정 API (`/api/scm/settings/procurement`)**: GET 일반 사용자 조회 허용, PUT master/admin 전용 및 Zod 검증, auditLogger 연동. 단위 테스트 4종 완료.
3. **거래처 수동 차단 API (`/api/scm/clients/[id]/po-block`)**: master/admin 권한 검사, reason 최대 200자 제한, `po_blocked`/`po_block_reason`/`po_blocked_by`/`po_blocked_at` 원자적 갱신, auditLogger 연동. 단위 테스트 5종 완료.
4. **purchase.service.ts createOrder**: 트랜잭션 전 품질 및 정책 사전 조회(실패 시 기본값 안전 지속), 트랜잭션 내 `poBlocked` 및 SQM 판정 가드, BLOCK 시 409 예외 발생, FLAG 시 `sqm_flag: true, sqm_policy: policy, sqm_reason: reason` 저장. 엄격 트랜잭션 테스트 6종 완료.
5. **approve route**: `poData.sqm_flag === true && poData.sqm_policy === 'APPROVAL' && !isHQAdmin`인 경우 `SQM_HQ_APPROVAL_REQUIRED` 403 차단, 지점장/본사이사/WARN/정상 발주 권한 분기 검증 완료.
6. **UI 컴포넌트**:
   - `ProcurementPolicySection.tsx`: 라디오 3종 선택 및 저장 지원.
   - `WorkspaceTabContent.tsx`: `isMasterOrAdmin` 조건으로 렌더링 배선.
   - `ClientsTable.tsx`: `po_blocked` 빨간 배지 및 관리자 차단/해제 토글 버튼 + 사유 prompt 연동.
   - `PurchaseOrderRow.tsx`: 공급사명 옆 `sqm_flag` 배지 및 마우스 호버 사유 툴팁 표시.
7. **다국어(i18n)**: ko, en, ja, zh 4개 언어 파일에 `scm.poBlocked`, `scm.sqmNeedsHq`, `scm.sqmWarn`, `settings.procurement.title`, `settings.procurement.warn`, `settings.procurement.approval`, `settings.procurement.block`, `scm.poBlockToggle`, `scm.poBlockReasonPrompt` 등록. `npm run check-i18n` 0 에러 통과.

---

## 4. `verify` 명령 실행 결과 (Exit code: 0)

실행 명령:
```bash
cmd /c "node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/scm/procurementPolicy.ts src/lib/scm/procurementPolicy.test.ts src/app/api/scm/settings src/app/api/scm/clients src/services/purchase.service.ts src/services/purchase.service.sqm.test.ts src/app/api/scm/purchase-orders/approve src/components/settings/ProcurementPolicySection.tsx src/components/settings/tabs/WorkspaceTabContent.tsx src/components/warehouse/clients/ClientsTable.tsx src/hooks/clients/types.ts src/components/SCM/table/PurchaseOrderRow.tsx && npx vitest run src/lib/scm src/app/api/scm src/services src/app/api/trade src/app/api/mrp src/lib/inventory src/lib/purchase src/lib/qms src/components/settings src/components/SCM && npm run check-i18n && node scripts/harness/line-guard.mjs"
```

실행 출력 (끝 10줄):
```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (74) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
