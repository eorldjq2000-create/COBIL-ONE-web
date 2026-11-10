# REPORT: PGR33-NS 생산 보강 액션 및 OEE·외주 수불·원가 설정 라우트 신설

## 1. 사전 실패 시험 확인 (Step 1)
신설 시험 `tests/pg/w4_production_server_patch.test.ts`를 작성하고 포그라운드 실행하여 기존 스텁 부재로 인한 실패를 확인하였습니다.

```
 RUN  v4.1.12 A:/lanes/pgr33-ns

 ❯ tests/pg/w4_production_server_patch.test.ts (2 tests | 2 failed) 1706ms
     × should calculate equipment OEE kpi and return valid ratios via /api/v2/production/equipment?mode=kpi 62ms
     × should generate purchase orders from MRP shortage materials atomically 1ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_production_server_patch.test.ts > W4 production server patch: OEE kpi, MRP PO generation, costing & subcontract > should calculate equipment OEE kpi and return valid ratios via /api/v2/production/equipment?mode=kpi
AssertionError: expected 503 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 503

 ❯ tests/pg/w4_production_server_patch.test.ts:47:24
     45|     };
     46|
     47|     expect(res.status).toBe(200);
       |                        ^
     48|     expect(res.body.availability_rate).toBeGreaterThanOrEqual(0);
     49|     expect(res.body.oee).toBeDefined();

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  tests/pg/w4_production_server_patch.test.ts > W4 production server patch: OEE kpi, MRP PO generation, costing & subcontract > should generate purchase orders from MRP shortage materials atomically
AssertionError: expected 501 to be 201 // Object.is equality

- Expected
+ Received

- 201
+ 501

 ❯ tests/pg/w4_production_server_patch.test.ts:71:24
     69|     };
     70|
     71|     expect(res.status).toBe(201);
       |                        ^
     72|     expect(res.body.created_po_count).toBeGreaterThan(0);
     73|     expect(res.body.po_ids.length).toBeGreaterThan(0);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯
```

## 2. 작업 내역 (Step 2)
`owns` 범위 내의 서버 모듈, 엔드포인트 및 단위 시험을 구현하였습니다:

1. **설비 OEE 종합효율 산출 기능 연동**:
   - `src/server/production/w4/equipment.ts`: 계획 시간 대비 비가동 시간 차감 가동률(`availability_rate`), 성능 및 양품률을 반영한 OEE 산출 헬퍼 `calculateEquipmentOee` 추가.
   - `src/app/api/v2/production/equipment/route.ts`: `mode=kpi` 요청 시 503 예외를 제거하고 비가동 이벤트 기간 집계를 통해 OEE 지표(가동률, OEE 비율 등)를 200 OK로 반환하도록 구현.
2. **MRP 부족자재 구매발주서 일괄 생성 라우트 신설**:
   - `src/app/api/v2/production/mrp/generate-po/route.ts`: 부족 자재 목록 또는 `mrp_run_id`로부터 협력사(Supplier)별로 그룹핑하여 `app.purchase_order` 및 `app.purchase_order_line`을 원자적 트랜잭션으로 생성하고 문서 번호(`PO`)를 발급하는 POST 엔드포인트 신설.
3. **원가 기준 설정 저장 모듈 신설**:
   - `src/server/engines/costing/settings.ts`: `app.company_setting` (`setting_key='costing'`)에 표준임률, 간접비 배부기준을 저장하고 조회하는 `saveCostSettings`, `getCostSettings` 신설.
4. **외주 사급자재 출고/입고 원자 수불 트랜잭션 함수 구축**:
   - `src/server/production/w4/subcontract.ts`: `executeSubcontractMaterialIssue` 및 `executeSubcontractReceipt`를 구현하여 외주 사급자재 출고 시 `app.stock_movement` 생성 및 `app.subcontract_material_issue` 연동, 상태 전이(`MATERIAL_ISSUED`, `RECEIVED`)를 원자적으로 처리.
5. **단위 검증 테스트 파일**:
   - `tests/pg/w4_production_server_patch.test.ts`: OEE KPI 산출(200), MRP PO 일괄 생성(201), 원가 설정 저장/조회, 외주 사급자재 출고/입고 수불 전 과정을 검증하는 4개 테스트 케이스 작성.

## 3. owns 밖 미수정 파일 보고
- `tests/pg/w4_n_shift_equipment.test.ts:105-106`:
  기존 시험이 과거 스텁 응답인 `expect(kpi.status).toBe(503)` 및 `'EQUIPMENT_KPI_BASIS_NOT_INTEGRATED'`를 검증하도록 작성되어 있습니다. 이번 계약으로 `mode=kpi`가 실제 OEE 지표와 200 OK를 반환하도록 정상 구현되었으므로, 해당 단언을 200 OK 검증으로 업데이트해야 합니다. `owns` 범위 밖이므로 본 작업에서는 수정하지 않았습니다.

## 4. 최종 검증 결과 (Step 3)

### npx tsc --noEmit
```
Exit code: 0
전체 타입 검사 통과 (오류 0건)
```

### npx vitest run -c vitest.pg.config.mts tests/pg/w4_production_server_patch.test.ts
```
 RUN  v4.1.12 A:/lanes/pgr33-ns

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  2.92s
```

### 관련 기존 테스트 (회귀 검증)
- `tests/pg/w4_n_subcontract_eco.test.ts`: 4 passed (4)
- `tests/pg/w4_n_planning.test.ts`: 8 passed (8)
- `tests/pg/w4_n_execution.test.ts`: 3 passed (3)

### 라인 가드 & 아키텍처 가드
```
node scripts/harness/line-guard.mjs:
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

node scripts/harness/modal-portal-guard.mjs:
[Modal Portal] PASS: 1379 files scanned, 0 unportaled modal elements

node scripts/harness/view-inline-guard.mjs:
PASS view-inline guard: 0 violations found
```

## 5. 수정한 파일 목록 (owns 대조)
- `src/server/production/w4/equipment.ts` (145 lines, owns 일치)
- `src/server/production/w4/subcontract.ts` (122 lines, owns 일치)
- `src/server/production/w4/recommendation.ts` (35 lines, owns 일치)
- `src/server/engines/costing/settings.ts` (68 lines, owns 일치)
- `src/app/api/v2/production/equipment/route.ts` (50 lines, owns 일치)
- `src/app/api/v2/production/mrp/generate-po/route.ts` (149 lines, owns 일치)
- `tests/pg/w4_production_server_patch.test.ts` (155 lines, owns 일치)
- `REPORT_PGR33-NS.md` (owns 일치)
