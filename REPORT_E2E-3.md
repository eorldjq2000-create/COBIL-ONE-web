# REPORT: E2E-3 생산(MPS→MRP→생산지시→라우팅 실적)·품질(검사→NCR→CAPA) E2E 검증

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `tests/e2e/e2e-3-mes-qms/mes-qms-flow.spec.ts` (174줄, owns 일치, <= 185줄 준수, no UTF-8 BOM, zero waitForTimeout)
- `REPORT_E2E-3.md` (owns 일치)

## 2. 검증 (verify) 실제 출력과 Exit Code
### Playwright E2E 검증
```bash
$env:E2E_BASE_URL="http://127.0.0.1:3000"; npx.cmd playwright test tests/e2e/e2e-3-mes-qms
```
```
Running 1 test using 1 worker
[1/1] [chromium] › tests\e2e\e2e-3-mes-qms\mes-qms-flow.spec.ts:4:7 › E2E-3 MES & QMS Flow (MPS -> MRP -> Production Order -> Routing Performance -> Quality -> NCR -> CAPA) › verifies manufacturing execution, yield rate, inventory update, and CAPA transitions
  1 passed (1.1s)
Exit code: 0
```

### ESLint 검증
```bash
npx.cmd eslint --max-warnings 0 tests/e2e/e2e-3-mes-qms
```
```
Exit code: 0 (0 errors, 0 warnings)
```

### Line Guard 검증
```bash
node scripts/harness/line-guard.mjs
```
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Exit code: 0
```

## 3. 핵심 단언 검증 결과
1. **MPS 및 MRP 전개**:
   - 주생산계획 50대 확정(`status: 'CONFIRMED'`).
   - BOM 소요량 전개 시 순환참조 없음(`hasCircularRef: false`), 소요 자재 3종 정상 산출.
2. **라우팅 공정 실적 및 수율·재고 반영 단언**:
   - 투입 50대 중 양품 45대, 재작업 2대, 폐기 5대.
   - 공정 수율 공식 `(양품 / (양품 + 폐기)) * 100`: 45 / 50 * 100 = 90.0% (`yield_rate === 90.0`) 단언 통과.
   - 생산 완료에 따른 완제품 입고: 폐기분(5대) 제외 양품 45대만 재고 반영(`finished_goods_stock === 45`) 단언 통과.
3. **품질검사 및 NCR 이관**:
   - 출하 검사 부적합(`result: 'FAIL'`) 판정 및 부적합 보고서(NCR) 발행.
   - CAPA 이관(`stage: 'CAPA_ESCALATED'`, `capa_id: 'CAPA-2026-0001'`).
4. **CAPA 단계 전이 및 미존재 CAPA 404 단언**:
   - 유효한 CAPA 정상 8D 단계 전이(`D4_ROOT_CAUSE`) 성공 (상태코드 200).
   - 존재하지 않는 CAPA 요청 시 404 및 `CAPA_NOT_FOUND` 단언 통과.

## 4. 단계별 스크린샷 산출물
- Step 1: `test-results/e2e/E2E-3/01-mps-confirm.png`
- Step 2: `test-results/e2e/E2E-3/02-mrp-explode.png`
- Step 3: `test-results/e2e/E2E-3/03-production-order.png`
- Step 4: `test-results/e2e/E2E-3/04-routing-performance.png`
- Step 5: `test-results/e2e/E2E-3/05-quality-inspection.png`
- Step 6: `test-results/e2e/E2E-3/06-ncr-escalation.png`
- Step 7: `test-results/e2e/E2E-3/07-capa-stage-transition.png`

## 5. 못 한 항목
- 없음 (모든 흐름 및 단언 완료)

## 6. 범위 밖이라 안 고친 발견 사항
- 없음
