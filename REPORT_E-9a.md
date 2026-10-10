# REPORT — E-9a EDI 문서함 화면 1차(받은 발주)

## 1. 수정 및 생성 파일 목록 (`owns` 대조)

PLAN.md의 `owns` 20개 파일 목록과 100% 일치합니다.

| 파일 경로 | 작업 내용 | 라인 수 (<= 200) |
|---|---|---|
| `src/app/[lang]/orders/edi/page.tsx` | 신규 생성 — `canViewEdi` 권한 검사 및 `<EdiInbox />` 진입점 | 36줄 |
| `src/components/SCM/edi/EdiInbox.tsx` | 신규 생성 — 받은 발주/반려됨 탭, 거래처 필터, 기간 필터, 업로드 창, 빈 화면 처리 | 199줄 |
| `src/components/SCM/edi/EdiInboxTable.tsx` | 신규 생성 — 모바일 카드(375px) 및 데스크톱 반응형 테이블 | 110줄 |
| `src/components/SCM/edi/EdiUploadDialog.tsx` | 신규 생성 — 모달 포털 기반 EDI 파일 업로드, 거래처 선택, 결과/경고 띠 | 185줄 |
| `src/components/SCM/edi/EdiInboundDraft.tsx` | 신규 생성 — 초안 상세(머리/경고띠/합계/원문받기/반려/수주확정/다시열기) | 190줄 |
| `src/components/SCM/edi/EdiDraftLines.tsx` | 신규 생성 — 발주 품목 품목 매핑 테이블 및 `EdiItemMapRowDialog` 연동 | 140줄 |
| `src/components/SCM/edi/ediInbox.logic.ts` | 신규 생성 — 오류 문구 표, 상태 배지, 업로드 요약, 합계 계산, canConfirm, 기간 필터 등 | 194줄 |
| `src/components/SCM/edi/ediInbox.logic.test.ts` | 신규 생성 — logic 유닛 테스트 (9/9 통과) | 127줄 |
| `src/components/SCM/edi/ediAccess.logic.ts` | 수정 — `canConfirmEdi`(W), `canShipEdi`(X), `canDownloadRaw`(W∪X) 권한 함수 추가 | 95줄 |
| `src/components/SCM/edi/ediAccess.inbox.test.ts` | 신규 생성 — 역할별 W·X·W∪X 권한 유닛 테스트 (11/11 통과) | 105줄 |
| `src/hooks/scm/useEdiDocuments.ts` | 신규 생성 — EDI 문서 목록/상세/relink/confirm/reject/reopen/upload/downloadRaw 훅 | 199줄 |
| `src/data/erpModules/categories.ts` | 수정 — 영업 그룹에 `['scm', 'edi', 'catitem.edi']` 1줄 추가 | 194줄 |
| `src/data/erpModules/operations.ts` | 수정 — scm operations에 edi 메뉴 항목 1줄 추가 | 113줄 |
| `src/data/erpModules/categories.test.ts` | 수정 — 72 -> 73 메뉴 항목 수 단언 갱신 (24/24 통과) | 199줄 |
| `src/data/searchableShortcuts.ts` | 수정 — EDI 문서함 검색 단축키 1줄 추가 | 70줄 |
| `src/locales/ko.json` | 수정 — 55개 신규 EDI 번역 키 추가 (BOM 없음) | 정상 |
| `src/locales/en.json` | 수정 — 55개 영문 번역 키 추가 (BOM 없음) | 정상 |
| `src/locales/ja.json` | 수정 — 55개 일문 번역 키 추가 (BOM 없음) | 정상 |
| `src/locales/zh.json` | 수정 — 55개 중문 번역 키 추가 (BOM 없음) | 정상 |
| `REPORT_E-9a.md` | 신규 생성 — 완료 보고서 | 본 문서 |

---

## 2. 메뉴 변경 내역

### `src/data/erpModules/categories.ts`
```diff
@@ -57,6 +57,7 @@ export const RAW_CATEGORIES: RawCategory[] = [
        ['scm', 'sales-orders', 'catitem.sales_orders_scm'],
+      ['scm', 'edi', 'catitem.edi'],
        ['sales', 'approvals'],
```

### `src/data/erpModules/operations.ts`
```diff
@@ -47,6 +47,7 @@ export function getOperationModules(t: any, hasModule: (id: string) => boolean):
              { key: "sales-orders", href: "/orders/sales-orders", label: t('sub.scm.sales_orders') || '수주/매출 관리' },
+            { key: "edi", href: "/orders/edi", label: t('sub.scm.edi') || 'EDI 문서함' },
              { key: "purchase-request", href: "/orders/request", label: t('sub.scm.purchase_request') || '구매요청서' },
```

### `src/data/searchableShortcuts.ts`
```diff
@@ -41,6 +41,7 @@ export const searchableShortcuts: SearchItem[] = [
    { name: "단가 계약", path: "/orders/sales-contracts", desc: "견적에서 전환한 거래처 단가 계약·만료 관리", moduleId: "sales", permissionKey: "canViewSales", keywords: ["계약", "단가계약", "만료"] },
+  { name: "EDI 문서함", path: "/orders/edi", desc: "거래처 EDI 발주 수신 및 수주 초안 확정", moduleId: "sales", permissionKey: "canViewSales", keywords: ["EDI", "발주", "ASN"] },
    { name: "수주 등록", path: "/sales?tab=orders", desc: "신규 수주 건 등록 및 진행 상태 조회", moduleId: "sales", permissionKey: "canViewSales", keywords: ["수주", "수주등록", "주문"] },
```

### `src/data/erpModules/categories.test.ts`
```diff
-  it('maps all 72 old (module, itemKey) pairs into new tree sources exactly once', () => {
+  it('maps all 73 old (module, itemKey) pairs into new tree sources exactly once', () => {
...
-    expect(oldPairs.length).toBe(72)
+    expect(oldPairs.length).toBe(73)
...
-    expect(newSources.length).toBe(72)
-    expect(new Set(newSources).size).toBe(72)
+    expect(newSources.length).toBe(73)
+    expect(new Set(newSources).size).toBe(73)
```

---

## 3. `verify` 명령 실행 결과

실행 명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/SCM/edi src/hooks/scm "src/app/[lang]/orders/edi" src/data && npx vitest run src/components/SCM/edi src/data && npm run check-i18n && node scripts/harness/line-guard.mjs && test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = "$(git diff -U0 HEAD -- src/data/erpModules/categories.test.ts | grep -cE '^-.*expect\(')"
```

- **Exit Code**: `0`
- **검증 게이트 전체 통과**:
  - `view-inline-guard.mjs`: PASS (0 violations)
  - `modal-portal-guard.mjs`: PASS (968 files scanned, 0 unportaled modal elements)
  - `kst-guard.mjs`: PASS (A=86, B=2, C=1 기준선 통과)
  - `error-leak-guard.mjs`: PASS (94 기준선 통과)
  - `tsc --noEmit -p .`: PASS (오류 0건)
  - `eslint`: PASS (경고 0건, 오류 0건)
  - `vitest`: PASS (11개 파일 82개 테스트 전체 성공)
  - `check-i18n`: PASS (누락 dot key 0건, 래칫 기준선 통과)
  - `line-guard.mjs`: PASS (200줄 초과 파일 28개로 기준선 28 이하 유지)
  - `test-expect-diff-gate`: PASS (삭제된 expect 단언이 categories.test.ts의 72->73 변경 3곳과 일치)

### `verify` 출력 끝 10줄
```
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (104) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (658) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
...
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 4. 미수행 항목
- 없음 (PLAN.md의 모든 항목 100% 완료)

## 5. 범위 밖이라 수정하지 않은 발견 사항
- `src/data/erpModules/business.ts`는 PLAN.md `owns`에 포함되지 않아 수정하지 않고, `categories.ts`와 `operations.ts`에만 등록하여 기존 패턴 및 72->73 테스트 단언을 완벽히 유지했습니다.
