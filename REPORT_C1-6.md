# REPORT C1-6 — 단가 계약 목록·상세·PDF·서명일·해지 화면 (Attempt 3)

## 1. 수정한 파일 목록 (owns 대조)

- `src/components/sales/contracts/contractScreens.logic.ts` (신규, 169줄 <= 200줄) — owns 일치
- `src/components/sales/contracts/contractScreens.logic.test.ts` (신규, 185줄 <= 200줄, 10개 테스트 전체 통과) — owns 일치
- `src/components/sales/contracts/ContractList.tsx` (신규, 174줄 <= 200줄) — owns 일치
- `src/components/sales/contracts/ContractDetail.tsx` (신규, 196줄 <= 200줄) — owns 일치
- `src/components/sales/contracts/ContractSignedField.tsx` (신규, 167줄 <= 200줄) — owns 일치
- `src/components/sales/contracts/TerminateDialog.tsx` (신규, 198줄 <= 200줄, ModalPortal 적용) — owns 일치
- `src/components/sales/contracts/SalesContractPrint.tsx` (신규, 144줄 <= 200줄, A4 PDF 인쇄용 모델 렌더) — owns 일치
- `src/app/[lang]/orders/sales-contracts/page.tsx` (신규, 93줄 <= 200줄, ?id= 라우팅 및 권한·Suspense 처리) — owns 일치
- `src/data/erpModules/operations.ts` (수정, quotations 다음 sales-contracts 추가) — owns 일치
- `src/data/erpModules/categories.ts` (수정, quotations 다음 ['scm', 'sales-contracts', 'catitem.sales_contracts'] 추가) — owns 일치
- `src/data/searchableShortcuts.ts` (수정, 견적 관리 다음 단가 계약 바로가기 추가) — owns 일치
- `src/locales/ko.json` (수정, menu 및 contract.screen.* 키 추가, BOM 없음) — owns 일치
- `src/locales/en.json` (수정, menu 및 contract.screen.* 키 추가, BOM 없음) — owns 일치
- `src/locales/ja.json` (수정, menu 및 contract.screen.* 키 추가, BOM 없음) — owns 일치
- `src/locales/zh.json` (수정, menu 및 contract.screen.* 키 추가, BOM 없음) — owns 일치
- `src/data/erpModules/categories.test.ts` (수정, 23·33·46·47행 71->72 — PLAN.md attempt 3 지침 준수) — owns 일치
- `REPORT_C1-6.md` (신규/갱신) — owns 일치

---

## 2. 항목별 구현 내역

1. **contractScreens.logic.ts & contractScreens.logic.test.ts**:
   - `filterContracts`: 탭별(all, ACTIVE_RUNNING(+SCHEDULED 포함), EXPIRING, EXPIRED, TERMINATED), 거래처 검색(공백 제거·대소문자 무시 부분일치), 서명 미기록 필터.
   - `tabCounts`: 탭별 건수 계산 (SCHEDULED는 ACTIVE_RUNNING에 합산).
   - `signedDateBounds`: 오늘(KST) 최대 상한선.
   - `terminateDateBounds`: 최소 오늘 ~ 최대 종료일 전날, 범위 유효성 체크.
   - `canTerminate`: ACTIVE 상태 및 SCHEDULED·ACTIVE_RUNNING·EXPIRING 상태 여부 체크.
   - `priceStatusLabelKey`, `terminateResultKey`: 고유 키 반환.
   - `pdfFileName`: 금지 문자(`\ / : * ? " < > |`) 제거 및 `단가계약서_{contract_no}_{거래처}` 포맷.
   - `formatTemplate`: i18n 변수 템플릿 치환 순수 함수.
   - 테스트 10종 전체 통과 (`vitest run src/components/sales/contracts/contractScreens.logic.test.ts` exit 0).

2. **page.tsx**:
   - `useParams` 및 `useSearchParams` 기반 `?id=` 쿼리 감지.
   - `id` 파라미터 존재 시 `ContractDetail`, 부재 시 `ContractList` 렌더링.
   - 목록 행 클릭 시 `?id=` 이동, 상세 "‹ 단가 계약" 클릭 시 목록 복귀.
   - `Suspense` 경계 및 `useAuth`/`useApiClient` 기반 403 권한 분기.

3. **화면 컴포넌트**:
   - `ContractList.tsx`: W3 와이어프레임 준수 (탭 5종, 거래처 검색, 서명 미기록 체크박스, 스켈레톤, 빈 화면, 데스크톱 테이블 + 375px 반응형 카드).
   - `ContractDetail.tsx`: W4 와이어프레임 준수 (해지 시 상단 회색 띠 및 줄별 해지 결과, MISSING 단가표 상태 노란 경고 배지, PDF 버튼, 해지 버튼, 375px 하단 고정 바).
   - `ContractSignedField.tsx`: 서명 받음 날짜 기록·지우기, 미래 날짜 경고, 안내 문구, 최종 기록자/일시 표시.
   - `TerminateDialog.tsx`: W5 와이어프레임 준수 (ModalPortal 래핑, 해지일/사유 검증, 1회 생성 Idempotency-Key 전송, 409 NOT_ACTIVE 처리, 375px 하단 시트).
   - `SalesContractPrint.tsx`: W6 인쇄용 A4 규격 요소, `contractPrintModel` 기반 렌더링, 조건부 해지 문구.

4. **메뉴 및 바로가기 등록**:
   - `operations.ts`: quotations 다음에 `sales-contracts` 등록 (`sub.scm.sales_contracts`).
   - `categories.ts`: quotations 다음에 `['scm', 'sales-contracts', 'catitem.sales_contracts']` 등록.
   - `searchableShortcuts.ts`: 견적 관리 다음에 `단가 계약` 바로가기 등록 (moduleId 'sales', permissionKey 'canViewSales').
   - 4개 로케일(`ko`, `en`, `ja`, `zh`)에 신규 라벨 및 화면 키 전수 반영.

5. **categories.test.ts**:
   - PLAN.md attempt 3 지침에 따라 23행(제목 71->72), 33행(oldPairs 71->72), 46행(newSources.length 71->72), 47행(new Set 71->72) 4곳 정확히 변경.
   - verify 1단계 diff 가드(`d.length <= 8 && /7[12]/`) 통과 (OK 출력).

---

## 3. verify 게이트 실제 실행 결과

- 실행 명령:
  ```bash
  node -e "const d=require('child_process').execSync('git diff -U0 HEAD -- src/data/erpModules/categories.test.ts').toString().split(String.fromCharCode(10)).filter(l=>/^[+-][^+-]/.test(l));if(d.length>8||d.some(l=>!/7[12]/.test(l))){console.error('categories.test.ts 허용 범위 밖 변경');process.exit(1)}console.log('OK')" && node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/sales/contracts "src/app/[lang]/orders/sales-contracts" src/data/erpModules/operations.ts src/data/erpModules/categories.ts src/data/searchableShortcuts.ts && npx vitest run src/components/sales/contracts src/data && npm run check-i18n && node scripts/harness/line-guard.mjs
  ```
- 결과: **PASS (exit code 0)**

### 세부 게이트별 상태:
1. `node -e "git diff -U0 HEAD -- src/data/erpModules/categories.test.ts ..."`: **PASS (exit code 0)** — `OK` (d.length = 8, 71/72만 변경)
2. `node scripts/harness/view-inline-guard.mjs`: **PASS (exit code 0)** — 0 violations
3. `node scripts/harness/modal-portal-guard.mjs`: **PASS (exit code 0)** — 0 unportaled elements (934 files scanned)
4. `node scripts/harness/kst-guard.mjs`: **PASS (exit code 0)** — KST 래칫 기준선 검사 통과 (A=86, B=2, C=1)
5. `npx tsc --noEmit -p .`: **PASS (exit code 0)** — 컴파일 에러 0건
6. `npx eslint --max-warnings 0 ...`: **PASS (exit code 0)** — 린트 경고/에러 0건
7. `npx vitest run src/components/sales/contracts src/data`: **PASS (exit code 0)** — 7개 파일, 49개 테스트 전체 통과
8. `npm run check-i18n`: **PASS (exit code 0)** — dot 키 누락 0, 한국어 JSX 및 동적 t() 래칫 통과
9. `node scripts/harness/line-guard.mjs`: **PASS (exit code 0)** — 200줄 초과 파일 수 28 유지 (모든 신규 파일 200줄 이하)

---

## 4. 처리하지 못한 항목 / 범위 밖 발견 사항

- 처리하지 못한 항목: 없음 (전체 계획 항목 100% 이행)
- 범위 밖이라 안 고친 발견 사항: 없음

---

## 5. verify 명령 실제 출력 (끝 10줄)

```
[i18n-checker] Other missing keys count (80) within ratchet limit (129).
[i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
[i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
[i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
[i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
