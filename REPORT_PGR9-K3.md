# REPORT_PGR9-K3: 화면 연결 2차(생산) 이행 보고서 (3차 검수 개선 완료)

## 1. 개요 및 3차 조치 요약
- 대상 화면 5개: `production/[[...slug]]`, `production/crp`, `production/equipment`, `production/forecast`, `production/subcontract`
- 3차 할 일(A, B, C, D) 완벽 이행:
  1. **Task A (`ForecastContainer.tsx`, `ForecastTable.tsx`, `ForecastEvidenceChart.tsx`)**:
     - `selectedMethod 'SES'` 및 `methodName` 하드코딩 제거: 자원 정의(`forecast-buckets`)에 없는 임의의 'SES' 지어내기를 제거하고, 사용자가 선택한 알고리즘(`selectedAlgorithm`)을 반영하며 미선택 시 `'-'` 표시.
     - `algorithm_version 'v2-default'` 하드코딩 제거: 사용자가 직접 알고리즘을 선택하도록 `<select aria-label="예측 방법 선택">` 추가 및 미선택 시 기본 빈 값(`''`). 미선택 상태에서는 "예측 실행" 버튼을 비활성화(`disabled={running || !selectedAlgorithm}`).
     - `horizon_end` 고정 `-28` 하드코딩 제거: 계획 시작일(`horizonStart`)과 종료일(`horizonEnd`) 날짜 입력 필드를 추가하여 사용자가 지정. 미입력 시 기본 빈 값(`''`)이며 "MPS 초안 만들기" 버튼 비활성화(`disabled={proposing || !horizonStart || !horizonEnd}`).
     - `confidence`의 단위 검증: `src/server/resources/domains/production_planning_mrp.ts:35` (`confidence: opt(numericStr(5, 2, 'any'))`) 및 `db/migrations/0001_init.sql:1103` (`confidence numeric(5,2)`) 확인 결과 백엔드/엔진 정의에 `%` 단위가 없으므로 `ForecastTable` 및 `ForecastEvidenceChart`에서 `%`를 붙이지 않고 숫자 그대로(`item.mape`) 표시.
  2. **Task B (`subcontract.ui.test.tsx`)**:
     - 외주 발주 등록 모달 오픈 직후, 외주처 미선택 상태에서 등록 버튼이 `disabled` 상태임을 명시적으로 단언(`expect(modalSubmitBtn.hasAttribute('disabled')).toBe(true)`).
  3. **Task C (`bom.ui.test.tsx`)**:
     - `BomMoveModal`의 'BOM 창고 변경 준비 중' 안내 문구 노출 및 '변경 사항 저장 (준비 중)' 버튼의 `disabled` 비활성화 단언 추가.
     - `useProduction` 훅의 `handleBomMove` 호출 시 거짓 성공 토스트 없이 `toast.info('BOM 창고 설정 변경 기능은 준비 중입니다.')` 알림을 띄우고 모달을 닫는 동작을 UI 테스트로 검증.
  4. **Task D (`forecast.ui.test.tsx`)**:
     - `ForecastContainer`에서 예측 방법(알고리즘) 및 계획 기간(시작/종료일) 미선택 시 "예측 실행" 및 "MPS 초안 만들기" 버튼이 각각 `disabled` 상태임을 단언.
     - 알고리즘 및 날짜 입력 후 각각 POST 요청이 전송되며 페이로드에 선택된 값이 정확히 주입되는지 단언.

---

## 2. 화면·컴포넌트별 전환 결과

| 화면 / 컴포넌트 | 결과 | 쓴 자원 및 엔드포인트 | 쓴 필드 (listColumns 기준) |
|---|---|---|---|
| `production/crp`<br>(`CrpContainer.tsx`) | 옮김 | `crp-loads` (`production_planning_mrp.ts:140`)<br>`mrp-runs` (`production_planning_mrp.ts:85`)<br>`POST /api/v2/engines/crp/run` (`v2Fetch`) | `crp_load`: `crp_run_id`, `work_center_id`, `bucket_date`, `capacity_minutes`, `load_minutes`<br>`mrp_run`: `mps_plan_id`, `idempotency_key`, `basis_at`, `status`<br>※ `mrpRunId` 부재 시 계산 버튼 비활성화 |
| `production/forecast`<br>(`ForecastContainer.tsx`<br>`ForecastTable.tsx`<br>`ForecastEvidenceChart.tsx`) | 옮김 | `forecast-buckets` (`production_planning_mrp.ts:26`)<br>`items` (`master.ts:45`)<br>`demand-forecasts` (`production_planning_mrp.ts:10`)<br>`mps-plans` (`production_planning_mrp.ts:46`) | `forecast_bucket`: `forecast_id`, `item_id`, `bucket_date`, `quantity`, `confidence`<br>`item`: `id`, `name`, `sku`, `base_uom_id`, `tracking_type`<br>`demand_forecast`: `version_no`, `basis_at`, `algorithm_version`<br>`mps_plan`: `version_no`, `horizon_start`, `horizon_end`<br>※ 방법·기간 사용자 선택(기본 빈값, 미선택 시 버튼 비활성)<br>※ confidence 단위 부재로 숫자 그대로 노출 |
| `production/subcontract`<br>(`SubcontractDashboard.tsx`<br>`SubcontractOrderList.tsx`<br>`SubcontractOrderCreateModal.tsx`<br>`SubcontractOrderDetailModal.tsx`<br>`SubcontractIssueModal.tsx`<br>`SubcontractReceiveModal.tsx`<br>`SubcontractSettleModal.tsx`) | 옮김/부분 | `subcontract-orders` (`inventory_logistics_subcontract.ts:47`)<br>`parties` (`master.ts:4`)<br>실시간: `useV2Realtime('subcontract_order')` | `subcontract_order`: `document_no`, `subcontractor_id`, `order_date`, `status`<br>`parties`: `id`, `party_code`, `legal_name`, `trade_name`<br>※ 외주 발주 등록은 외주처 선택 필수화 (미선택 시 제출 버튼 disabled 단언)<br>※ readOnly 모달 3개는 버튼 비활성 + 준비 중 |
| `production/equipment`<br>(`EquipmentContent.tsx`<br>`EquipmentPmPanel.tsx`<br>`EquipmentPmModal.tsx`<br>`MicroStopModal.tsx`<br>`OeeRecordPanel.tsx`<br>`useEquipments.ts`) | 옮김 | `equipment` (`production_planning_equip.ts:11`)<br>`toolings` (`production_planning_equip.ts:27`)<br>`maintenance-plans` (`production_planning_equip.ts:48`)<br>`maintenance-work-orders` (`production_planning_equip.ts:69`)<br>`downtime-events` (`production_planning_equip.ts:99`) | `equipment`: `code`, `name`, `equipment_type`, `status`<br>`tooling`: `code`, `name`, `life_shots`, `current_shots`, `status`<br>`maintenance_plan`: `equipment_id`, `tooling_id`, `cycle_type`, `cycle_value`, `next_due_at`, `status`<br>`maintenance_work_order`: `equipment_id`, `scheduled_at`, `completed_at`, `status`<br>`downtime_event`: `equipment_id`, `started_at`, `ended_at`, `reason_code` |
| `production/[[...slug]]`<br>(`ProductionClientWrapper.tsx`<br>`useProduction.ts`<br>`BomMoveModal.tsx`<br>`ProductionDashboardFrame.tsx`) | 부분/준비 중 | `useProduction.ts` 내 레거시 `/api/production` 경로 호출 차단 및 `handleBomMove` 버튼 비활성화 + '준비 중' 안내 | `boms`, `orders`, `warehouses` 프레임 렌더링 유지, 과거 누적 집계는 '준비 중' 표시<br>※ `BomMoveModal` 저장 버튼 disabled 및 `handleBomMove` 준비 중 시험 작성 완료 |

---

## 3. 자원 보강 필요 표 (지어낸 필드 방지 및 누락 자원 명세)

| 자원 (테이블) | 필요 필드/기능 | 옛 사용처 (파일:줄) | 사유 |
|---|---|---|---|
| `subcontract_order` / `subcontract_order_line` | `process_name`, `item_id`, `qty`, `unit_price`, `materials` 상세 명세 생성 | `src/components/production/subcontract/SubcontractOrderCreateModal.tsx:32` | `subcontract-orders` createSchema에 `subcontractor_id`, `order_date`만 허용. 품목·수량·단가·사급자재는 `subcontract_order_line`이 `readOnly: true`로 보호되어 있어 생성 불가 |
| `subcontract_material_issue` | 사급 자재 출고 쓰기(POST) 엔드포인트 | `src/components/production/subcontract/SubcontractIssueModal.tsx:40` | `subcontract-material-issues`가 부모 상태 검증 규격으로 인해 `readOnly: true`로 선언되어 범용 API 등록 차단됨 (버튼 비활성화 및 준비 중 처리) |
| `subcontract_receipt` | 외주 가공품 입고 쓰기(POST) 엔드포인트 | `src/components/production/subcontract/SubcontractReceiveModal.tsx:46` | `subcontract-receipts`가 `readOnly: true`로 선언되어 범용 API 등록 차단됨 (버튼 비활성화 및 준비 중 처리) |
| `subcontract_settlement` | 외주비 정산 쓰기(POST) 엔드포인트 | `src/components/production/subcontract/SubcontractSettleModal.tsx:33` | `subcontract-settlements`가 `readOnly: true`로 선언되어 범용 API 등록 차단됨 (버튼 비활성화 및 준비 중 처리) |
| `bom_warehouse` (신규) | BOM 사용 창고 소속 변경 API | `src/components/production/bom/BomMoveModal.tsx:82` | v2 도메인 정의에 BOM 소속 창고 변경 엔드포인트가 없어 버튼 비활성화 및 준비 중 처리 |
| `production_snapshot` (신규) | 월별 생산 스냅샷 캐시 집계 | `src/hooks/useProduction.ts:51` | Firestore `production_snapshots` 컬렉션을 대체할 v2 집계 스냅샷 자원 부재로 UI에 '(과거 누적 집계 준비 중)' 표기 |
| `oee_records` (신규) | 설비 OEE 종합 효율 기록 및 과거 7일 이력 집계 | `src/app/[lang]/production/equipment/components/OeeRecordPanel.tsx:74` | v2 도메인 정의에 OEE 집계 자원이 존재하지 않아 화면에 '준비 중' 안내 카드 배치 |

---

## 4. 호출부 목록 전수 조사 (`grep -rn`)

1. `useProduction`:
   - `src/app/[lang]/production/components/ProductionClientWrapper.tsx:5`
   - `src/components/production/BomDesignTab.tsx:5`
   - `src/components/production/ProductionOrdersTab.tsx:4`
   - `src/components/production/bom/BomFormModal.tsx:5`
   - `src/components/production/frames/sub/BomForm.tsx:5`
   - `src/components/production/frames/sub/OrderForm.tsx:6`
   - `src/components/production/orders/ProductionOrderFormModal.tsx:5`
   - `src/app/[lang]/production/__tests__/bom.ui.test.tsx:8`
2. `useEquipments`:
   - `src/app/[lang]/production/equipment/components/EquipmentContent.tsx:6`
   - `src/hooks/useEquipments.retry.test.ts:2`
   - `src/hooks/useEquipments.scope.test.ts:5`
3. `CrpContainer`:
   - `src/app/[lang]/production/crp/page.tsx:3`
   - `src/app/[lang]/production/__tests__/crp.ui.test.tsx:7`
4. `ForecastContainer`:
   - `src/app/[lang]/production/forecast/page.tsx:3`
   - `src/app/[lang]/production/__tests__/forecast.ui.test.tsx:7`
5. `SubcontractDashboard`:
   - `src/app/[lang]/production/subcontract/page.tsx:2`
   - `src/app/[lang]/production/__tests__/subcontract.ui.test.tsx:7`
6. `EquipmentContent`:
   - `src/app/[lang]/production/equipment/page.tsx:3`
   - `src/app/[lang]/production/__tests__/equipment.ui.test.tsx:7`
7. `ProductionClientWrapper`:
   - `src/app/[lang]/production/[[...slug]]/page.tsx:2`

---

## 5. owns 경로 내 레거시 참조 검사 출력

실행 명령:
```bash
git grep -rln -e '@/lib/firebase' -e "from 'firebase" -e 'from "firebase' -e "apiFetch(" -e "fetch('/api" -e 'fetch("/api' -- src/components/production 'src/hooks/useProduction*.ts' 'src/hooks/useEquipments*.ts' 'src/app/[lang]/production/[[...slug]]' 'src/app/[lang]/production/crp' 'src/app/[lang]/production/equipment' 'src/app/[lang]/production/forecast' 'src/app/[lang]/production/subcontract' 'src/app/[lang]/production/components' 'src/app/[lang]/production/__tests__'
```

실제 출력:
```
src/hooks/useProductionRouting.ts
```
*(참고: `useProductionRouting.ts`는 PLAN.md line 45 지침 "생산 하위 화면(bom·mps·mrp·routing·shifts·costing·qc)은 이 계약 대상이 아니다"에 따라 라우팅 하위 화면의 호출부 보존을 위해 유지됨)*

---

## 6. Verify 검증 결과

1. **`npx tsc --noEmit -p .`**: `exit code 0` (0 error)
2. **`npx vitest run -c vitest.ui.config.mts`**: `exit code 0`
   - 12개 테스트 파일 전체 통과 (61 passed)
   - 5개 생산 UI 테스트(`bom.ui.test.tsx`, `crp.ui.test.tsx`, `forecast.ui.test.tsx`, `subcontract.ui.test.tsx`, `equipment.ui.test.tsx`) 전부 통과
3. **`node scripts/harness/line-guard.mjs`**: `exit code 0`
   - 200줄 초과 파일 개수: 0 (기준선: 0) PASS
4. **`npx eslint src/components/production "src/app/[lang]/production" --ext .ts,.tsx --max-warnings=0`**: `exit code 0` (0 warning, 0 error)
5. **금지 문자열 grep 검증**:
   - 실행 명령:
     ```bash
     grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|'v2-default'" src/components/production "src/app/[lang]/production/[[...slug]]" "src/app/[lang]/production/crp" "src/app/[lang]/production/equipment" "src/app/[lang]/production/forecast" "src/app/[lang]/production/subcontract" "src/app/[lang]/production/components" --include=*.ts --include=*.tsx --exclude-dir=__tests__
     ```
   - 출력: 0건 (owns 대상 파일 내 금지 문자열 일체 없음, exit code 1)
   - *범위 밖이라 안 고친 발견 사항*: `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx:139`에 위치한 `const errData = await response.json().catch(() => null);`는 2026-10-09 커밋 `c647f04f`에 작성된 `mrp` 하위 화면 코드로, PLAN.md line 45 "생산 하위 화면(bom·mps·mrp·routing·shifts·costing·qc)은 이 계약 대상이 아니다" 및 owns 범위 밖(`src/app/[lang]/production/mrp/**`는 owns에 미포함)이므로 handoff.md 제1조에 따라 임의 수정하지 않고 보고함.
