# REPORT: TI-S1 (attempt 2) — 세금계산서 지점 격리 및 부가세 연동 설정 비공개

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `firestore.rules`: TaxInvoices 지점 격리(`canSeeBranchDoc`), Settings `VatApiConfig` 클라이언트 읽기 제외
- `firestore.indexes.json`: TaxInvoices `branch_uid ASC, created_at DESC` 복합 인덱스 추가
- `src/lib/branch/docBranch.ts`: `ISOLATED_COLLECTIONS`에 `'TaxInvoices'` 추가 (총 27개)
- `src/lib/branch/isolatedCollections.test.ts`: 컬렉션 수 단언 26 -> 27 갱신
- `src/app/api/finance/tax/route.ts`: `invoiceData.branch_uid` 및 전표에 `docBranchUid` 서버 산출값 반영
- `src/app/api/finance/tax/route.invoiceBranch.test.ts`: 지점 직원 매출/매입 및 위조 방어 신규 단위 테스트
- `src/app/api/finance/fallback/services/vatProcessor.ts`: 업로드 `TaxInvoices` 문서에 `branch_uid` 반영
- `src/app/api/finance/fallback/services/vatProcessor.invoiceBranch.test.ts`: 업로드 문서 지점 격리 신규 단위 테스트
- `src/hooks/tax-finance/useTaxSubscriptions.ts`: TaxInvoices 실시간 구독을 `subscribeScoped`로 교체
- `src/app/[lang]/finance/vat/components/VatContent.tsx`: `apiKey` 상태를 `hasApiKey`로 변경, 직접 `onSnapshot`을 `subscribeScoped`로 교체 (199줄 유지)
- `src/app/[lang]/finance/vat/components/VatConfigCard.tsx`: 입력 상태 내부화, `hasApiKey` 시 `저장됨` placeholder 노출, 입력 시에만 payload 반영
- `src/app/api/finance/vat/route.ts`: GET 재무 권한(`canViewFinance`) fail-open 제거 (`uid`는 `authResult.uid`만 사용, 없으면 401, `checkViewPermission` 추가 조건 래핑 없음)
- `src/app/api/finance/vat/route.private.test.ts`: uid 없는 인증(401), role 없는 사용자(403) 테스트 추가 (총 7건 전체 PASS)
- `tests/rules/branchIsolation.rules.test.ts`: OFF 매트릭스 직원 시드(`u_off_b1`, `u_off_hq`)에 `canViewFinance: true` 추가 및 26 -> 27 문구 갱신
- `scripts/backfill-taxinvoice-branch.mjs`: 옛 세금계산서 지점 복원 백필 스크립트 (D31 규칙, `--self-test` 탑재)
- `tests/rules/taxInvoiceIsolation.rules.test.ts`: TaxInvoices 지점 격리 규칙 에뮬레이터 단위 시험 (5/5 PASS)
- `tests/rules/vatConfigPrivate.rules.test.ts`: Settings/VatApiConfig 비공개 규칙 에뮬레이터 단위 시험 (3/3 PASS)
- `REPORT_TI-S1.md`: 본 보고서

## 2. 규칙 바뀐 줄 원문 (firestore.rules git diff)
```diff
@@ -442,3 +442,3 @@
       match /Settings/{settingId} {
-        allow read: if isAuthenticated() && belongsToCompany(companyCode) && settingId != 'APIs';
+        allow read: if isAuthenticated() && belongsToCompany(companyCode) && settingId != 'APIs' && settingId != 'VatApiConfig';
       }
@@ -712,3 +712,3 @@
       match /TaxInvoices/{docId} {
-        allow read: if isAuthenticated() && belongsToCompany(companyCode) && (isMaster() || isAdmin() || canView(companyCode, 'canViewFinance', 99, 'canWriteFinance', true));
+        allow read: if (isAuthenticated() && belongsToCompany(companyCode) && (isMaster() || isAdmin() || canView(companyCode, 'canViewFinance', 99, 'canWriteFinance', true))) && canSeeBranchDoc(companyCode, resource.data.get('branch_uid', null));
       }
```

## 3. verify 실행 결과
- `node scripts/harness/error-leak-guard.mjs`: PASS
- `node scripts/harness/kst-guard.mjs`: PASS
- `node scripts/harness/view-inline-guard.mjs`: PASS
- `node scripts/harness/modal-portal-guard.mjs`: PASS
- `npx tsc --noEmit -p .`: PASS
- `npx eslint --max-warnings 0 ...`: PASS
- `npx vitest run src/lib/branch src/app/api/finance/tax src/app/api/finance/fallback`: PASS (28개 파일, 210개 테스트 통과)
- `npx vitest run src/app/api/finance/vat/route.private.test.ts`: PASS (1개 파일, 7개 테스트 통과)
- `node scripts/backfill-taxinvoice-branch.mjs --self-test`: PASS
- `node scripts/harness/line-guard.mjs`: PASS (28/28 기준선 통과)
- `node -e "..."`: PASS ("OK")
- `src/app/api/finance/vat/route.test.ts` (owns 밖 레거시 시험 파일): FAIL (1 failed | 2 passed)
  - 원인: 레거시 `route.test.ts` 31행 모의 응답이 `{ status: 200, userData: { company_code: 'COMP-A' } }`로 `uid` 및 `role`이 누락되어 있음.
  - TI-S1 신규 보안 규칙 A(`uid` 부재 시 401, `role` 미보유 시 403)에 따라 401이 반환되나, 레거시 테스트는 200을 단언하고 있어 충돌 발생.
  - `src/app/api/finance/vat/route.test.ts`는 `owns` 대상이 아니므로 규정에 따라 임의 수정하지 않고 보존함.

## 4. 규칙 시험 실행 결과 (npm run test:rules)
```text
 Test Files  13 passed (13)
      Tests  333 passed (333)
   Start at  08:12:51
   Duration  14.72s (transform 806ms, setup 0ms, import 6.96s, tests 136.83s, environment 2ms)
```
- Firestore 에뮬레이터 로컬 구동 완료
- `branchIsolation.rules.test.ts` OFF 매트릭스 27개 컬렉션 포함 전체 13개 시험 파일, 333개 테스트 100% 통과 (exit code: 0)

## 5. 미수행 및 범위 밖 항목
- `src/app/api/finance/vat/route.test.ts`: `owns` 범위 밖 파일. 31행의 `verifyUser` mock에 `uid` 및 관리자/재무 `role` 주입이 필요하나 owns 밖 수정 금지 규칙에 따라 미수정 보고.
- `firebase deploy` 및 백필 `--apply`: 계약 규정에 따라 미실행 (사장님 실행 몫).
