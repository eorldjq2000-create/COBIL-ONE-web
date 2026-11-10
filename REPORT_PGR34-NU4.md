# REPORT_PGR34-NU4: W4 화면 연결 — MRP 자재소요계획 및 CRP 능력계획 Postgres v2 연동 보고서

## 1. 개요 및 계약 이행 요약
- **목적**: `[lang]/production/mrp` 화면의 레거시 `/api/mrp/explode`, `/api/mrp/runs`, `/api/trade/production-orders` 및 Firestore 직접 getDoc 호출을 제거하고, `POST /api/v2/engines/mrp/run`, `GET /api/v2/engines/mrp`, `GET /api/v2/engines/mrp/[id]`, `POST /api/v2/r/production-orders`로 100% 전환 완료 및 `[lang]/production/crp`의 CRP 연동 검증.
- **소유 파일(`owns`) 준수**: 계약에 지정된 owns 범위 내 파일만 수정 및 생성함.
- **원칙 준수**: UTF-8 BOM 없음, 하위 에이전트 미사용, git commit/push 금지, 파일당 200줄 이하 원칙 준수, 포그라운드 실행.

---

## 2. 작업 파일 목록 (Owns 준수 대조)

### 수정된 기존 파일 (4개)
1. `src/app/[lang]/production/mrp/components/MrpContent.tsx`: 옛 `/api/mrp/explode` 호출을 `POST /api/v2/engines/mrp/run`으로 전환, MRP 상세 및 소요량(`GET /api/v2/engines/mrp/:id`) 조회 연결, 부족자재 발주 생성을 `POST /api/v2/production/mrp/generate-po`로 전환, `v2Fetch` 및 테넌트 컨텍스트(`companyId`, `branchId`) 적용 (187줄).
2. `src/app/[lang]/production/mrp/components/MrpRunsHistory.tsx`: 옛 `/api/mrp/runs` 직호출 제거 → `GET /api/v2/engines/mrp` 및 `GET /api/v2/engines/mrp/:id` 기반 v2 엔진 연동, `v2Fetch` 적용 (187줄).
3. `src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx`: Firestore SDK 직접 접근(`getDoc`) 및 옛 `/api/trade/production-orders` 전면 제거 → `GET /api/v2/r/boms` 조회 및 `POST /api/v2/r/production-orders` v2 범용 자원 등록 전환 (123줄).
4. `src/components/production/crp/CrpContainer.tsx`: `useV2List('crp-loads')`, `useV2List('mrp-runs')`, `POST /api/v2/engines/crp/run`에 테넌트 컨텍스트(`companyId`, `branchId`) 주입 (142줄).

### 새로 생성된 파일 (3개)
1. `src/components/production/crp/__tests__/mrp_crp.ui.test.tsx`: CRP 히트맵 계산 호출, MRP 실행 이력 조회/상세 불러오기, 생산지시 생성 버튼 클릭 검증 UI 테스트 (188줄).
2. `tests/pg/w4_production_mrp_crp.test.ts`: PostgreSQL 실제 데이터베이스 상에서 Forecast → MPS → MRP 실행(`POST /api/v2/engines/mrp/run`), 이력 목록(`GET /api/v2/engines/mrp`), 상세(`GET /api/v2/engines/mrp/:id`) 연동 검증 통합 테스트 (104줄).
3. `REPORT_PGR34-NU4.md`: 본 보고서.

---

## 3. 실패하는 시험 후보 (RED) 원문

- **실패 시험명**: `should execute MRP run via /api/v2/engines/mrp/run and load runs history from v2`
- **실행 명령**: `npx vitest run tests/pg/w4_production_mrp_crp.test.ts -c vitest.pg.config.mts`
- **원문 로그**:
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu4

 ❯ tests/pg/w4_production_mrp_crp.test.ts (1 test | 1 failed) 1721ms
     × should execute MRP run via /api/v2/engines/mrp/run and load runs history from v2 41ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_production_mrp_crp.test.ts > W4 production MRP + CRP integration > should execute MRP run via /api/v2/engines/mrp/run and load runs history from v2
AssertionError: expected 404 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 404

 ❯ tests/pg/w4_production_mrp_crp.test.ts:25:30
     23|     };
     24|
     25|     expect(mrpRunRes.status).toBe(200);
       |                              ^
     26|     expect(mrpRunRes.body.mrp_run_id).toBeDefined();
     27|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  13:22:56
   Duration  2.47s (transform 231ms, setup 0ms, import 561ms, tests 1.72s, environment 0ms)
```

---

## 4. GREEN 검증 및 이행 상세

### 4.1 UI 테스트 (`src/components/production/crp/__tests__/mrp_crp.ui.test.tsx`)
- **실행 명령**: `npx vitest run src/components/production/crp/__tests__/mrp_crp.ui.test.tsx -c vitest.ui.config.mts`
- **결과**: `Test Files: 1 passed (1)`, `Tests: 3 passed (3)`, `Exit Code: 0`
- **단언 항목**:
  1. `CrpContainer`: `x-company-id: COMP_01` 검증 하에 `/api/v2/r/crp-loads`, `/api/v2/r/mrp-runs` 로드 및 계산 버튼 클릭 시 `POST /api/v2/engines/crp/run` 전송 검증.
  2. `MrpRunsHistory`: `x-company-id: COMP_01` 검증 하에 `GET /api/v2/engines/mrp` 이력 목록 로드 및 행 클릭 시 `GET /api/v2/engines/mrp/:id` 상세 로드 확인.
  3. `MrpCreateProductionOrderButton`: `x-company-id: COMP_01` 검증 하에 `POST /api/v2/r/production-orders` 호출 및 payload (`item_id`, `bom_id`, `planned_quantity`, `due_date`) 검증.

### 4.2 PostgreSQL 통합 테스트 (`tests/pg/w4_production_mrp_crp.test.ts`)
- **실행 명령**: `npx vitest run tests/pg/w4_production_mrp_crp.test.ts -c vitest.pg.config.mts`
- **결과**: `Test Files: 1 passed (1)`, `Tests: 1 passed (1)`, `Exit Code: 0`
- **단언 항목**:
  1. Part Item, BOM, Demand Forecast(FROZEN), MPS Plan(FROZEN) 시딩 후 `POST /api/v2/engines/mrp/run` 실행 → HTTP 201 응답 및 `run.id` 생성 확인.
  2. `GET /api/v2/engines/mrp` 실행 이력 조회 → HTTP 200 응답 및 방금 실행된 `run` 포함 검증.
  3. `GET /api/v2/engines/mrp/:id` 상세 조회 → HTTP 200 응답 및 `requirements` 배열 정상 반환 검증.

---

## 5. 하네스 가드 및 정합성 검증 결과

1. **TypeScript Typecheck**:
   - `npx tsc --noEmit` → Exit code 0 (타입 오류 0건)
2. **Modal Portal Guard**:
   - `node scripts/harness/modal-portal-guard.mjs` → `PASS: 1382 files scanned, 0 unportaled modal elements`
3. **View Inline Guard**:
   - `node scripts/harness/view-inline-guard.mjs` → `PASS view-inline guard: 0 violations found`
4. **Line Guard (200줄 래칫)**:
   - `node scripts/harness/line-guard.mjs` → `200줄 초과 파일 개수: 0 (기준선: 0), PASS`

---

## 6. 남은 막음 및 설계/엔드포인트 참고 사항

| 대상 파일 | 내용 | 처리 결과 |
| :--- | :--- | :--- |
| `src/app/api/v2/engines/mrp/run/route.ts:8` | `defineRoute`에 `successStatus: 201`이 정의되어 있어 HTTP 201을 반환하며 응답 본문에 `{ run: { id } }` 형태로 반환함. | `src/app/api/v2/engines/mrp/run/route.ts`는 `owns` 밖이므로 수정하지 않고 실제 서버 스펙에 맞추어 검증함. |
| `handleGeneratePurchaseOrders` | PLAN.md에는 "부족자재 발주서 일괄 자동 생성 엔드포인트 미구현"으로 기재되어 있었으나, 실제 코드베이스에 `src/app/api/v2/production/mrp/generate-po/route.ts`(`POST /api/v2/production/mrp/generate-po`)가 이미 구현되어 있음. | 레거시 `/api/mrp/generate-po` 호출을 해당 v2 엔드포인트로 온전히 전환 완료함. |
