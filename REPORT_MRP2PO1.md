# REPORT_MRP2PO1

## 1. 수정 파일 목록 (owns 대조)
- `src/app/[lang]/production/mrp/components/mrpToProductionOrder.logic.ts`: 생성 (BOM 소요자재 매핑 및 소수 수량 invalid 분리, 페이로드 빌더)
- `src/app/[lang]/production/mrp/components/mrpToProductionOrder.logic.test.ts`: 생성 (7개 테스트 케이스 전체 통과)
- `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx`: 생성 (권한/runId 검사, runId별 멱등키 관리, BOM 문서 조회, 생산지시 생성 및 409 처리)
- `src/app/[lang]/production/mrp/components/MrpContent.tsx`: 수정 (runId 상태 노출, 생산지시 버튼 배치)
- `src/components/SCM/SalesOrderDetailModal.tsx`: 수정 (|| 100 제거, 하단 단일 버튼 제거 및 각 품목별 작은 MRP 버튼 배치)
- `src/locales/ko.json`: 수정 (mrp.createProductionOrder, mrp.createProductionOrderConfirm, mrp.alreadyCreated 추가)
- `src/locales/en.json`: 수정 (동일 키 영문 추가)
- `src/locales/ja.json`: 수정 (동일 키 일문 추가)
- `src/locales/zh.json`: 수정 (동일 키 중문 추가)
- `REPORT_MRP2PO1.md`: 생성 (보고서)

owns 외 수정 파일: 없음

## 2. 항목별 구현 결과
1. `mrpToProductionOrder.logic.ts`: `bomMaterialsToItems`에서 양의 정수가 아닌 수량(소수점, 0, 음수, NaN)은 invalid 목록으로 격리. `buildProductionOrderPayload`에서 수량/납기일 검증 및 `ProductionOrderPayloadSchema`와 일치하는 페이로드 생성.
2. `MrpCreateProductionOrderButton.tsx`: `hasPermission(appUser, 'canWriteProduction')` 및 `runId` 존재 시에만 렌더. `useRef` 기반 runId별 멱등키 발급. BOM id/product_id/product_code 순회 조회. invalid 자재 시 toast 안내 후 중단. 409 응답 시 이미 생성 안내.
3. `MrpContent.tsx`: `[runId, setRunId]`로 변경 후 PO 버튼 옆에 `MrpCreateProductionOrderButton` 연결.
4. `SalesOrderDetailModal.tsx`: `|| 100` 폴백 제거. 하단 단일 버튼을 품목 행별 작은 MRP 버튼으로 전환 (`productId=<item_id>&targetQty=<item.qty>`).
5. 다국어(ko/en/ja/zh): 4개 언어 파일에 `mrp.createProductionOrder`, `mrp.createProductionOrderConfirm`, `mrp.alreadyCreated` 추가 (BOM 없음).

## 3. verify 실제 출력 및 exit code
- 실행 명령:
```bash
node scripts/harness/view-inline-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/components/SCM/SalesOrderDetailModal.tsx "src/app/[lang]/production/mrp/components" && npx vitest run "src/app/[lang]/production" src/components/SCM src/app/api/trade/production-orders && npm run check-i18n && node scripts/harness/line-guard.mjs
```
- exit code: `0`
- verify 끝 10줄:
```
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values
✅ [i18n-checker] All i18n checks passed cleanly!

=== RUNNING: node scripts/harness/line-guard.mjs ===
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

=== ALL VERIFY GATES PASSED (exit code: 0) ===
```

## 4. 처리하지 못한 항목
- 없음 (전체 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
