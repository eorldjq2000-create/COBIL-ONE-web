# REPORT PGR9-INT4

## 1. 병합별 충돌 파일 및 해결 내역

### 병합 1: `35630d0c` (R4 포함 통합 최신)
- **충돌 파일**: `PLAN.md`, `tests/pg/pgr3_z_registry.test.ts`
- **해결 내용**:
  - `PLAN.md`: HEAD 계약 유지 (`git checkout --ours PLAN.md`)
  - `tests/pg/pgr3_z_registry.test.ts`: R3(+1, system_notice)와 R4(+2, privacy_request, support_access)를 반영하여 `toHaveLength(235)`로 임시 해결 후 병합 커밋 (`33305533`)

### 병합 2: `rebuild/pgr8-r1-g` (R1 합격본 29d15bd5)
- **충돌 파일**: `PLAN.md`
- **해결 내용**:
  - `PLAN.md`: HEAD 계약 유지 (`git checkout --ours PLAN.md`) 후 병합 커밋 (`a846eab9`)
  - 운영 코드(자원 정의 등) 충돌 없이 자동 병합

### 병합 3: `rebuild/pgr8-r2-g` (R2 합격본 4a16bfa9)
- **충돌 파일**: `PLAN.md` (`tests/pg/pgr3_7_registry.test.ts`는 download_log 단언으로 자동 병합 완료)
- **해결 내용**:
  - `PLAN.md`: HEAD 계약 유지 (`git checkout --ours PLAN.md`) 후 병합 커밋 (`c21b882f`)

---

## 2. 공용 레지스트리 시험 및 도메인 지도 충돌 해결 (전 / 후)

### `docs/design/pg-rebuild/01_domain_map.md` (5절)
- **전**:
```markdown
- 테이블: `sales_target`, `sales_quotation`, `sales_quotation_line`, `sales_contract`, `sales_order`, `sales_order_line`, `sales_fulfillment_link`, `sales_return`, `sales_return_line`.
- 관계: 견적 → 계약/수주 → 재고 예약·출하 → 청구를 별 문서로 연결하고, 부분 출하·부분 반품은 연결행 수량으로 표현한다. `sales_target`은 사원·팀별 연도/기간별 목표 매출 및 실적을 관리한다.
- 상태: 견적 `DRAFT → SENT → ACCEPTED/REJECTED/EXPIRED`; 수주 `DRAFT → APPROVED → PARTIALLY_FULFILLED → FULFILLED/CANCELLED`; 반품 `REQUESTED → APPROVED → RECEIVED → REFUNDED/CLOSED`.
```
- **후**:
```markdown
- 테이블: `sales_target`, `sales_quotation`, `sales_quotation_line`, `sales_contract`, `sales_order`, `sales_order_line`, `sales_fulfillment_link`, `sales_return`, `sales_return_line`, `sample_request`.
- 관계: 견적 → 계약/수주 → 재고 예약·출하 → 청구를 별 문서로 연결하고, 부분 출하·부분 반품은 연결행 수량으로 표현한다. `sales_target`은 사원·팀별 연도/기간별 목표 매출 및 실적을 관리한다.
- 상태: 견적 `DRAFT → SENT → ACCEPTED/REJECTED/EXPIRED`; 수주 `DRAFT → APPROVED → PARTIALLY_FULFILLED → FULFILLED/CANCELLED`; 반품 `REQUESTED → APPROVED → RECEIVED → REFUNDED/CLOSED`; 샘플요청 `DRAFT → REQUESTED → SHIPPED → CLOSED`.
```
*(R3의 system_notice 처리 방식과 동일하게 도메인 지도 5절에 테이블 및 전이 상태를 명시하여 pgr3_2_registry 시험 구조에 일치시킴)*

### `tests/pg/pgr3_2_registry.test.ts`
- **전**:
```ts
const LABELS: Record<string, string> = {
  견적: 'sales_quotation',
  수주: 'sales_order',
  반품: 'sales_return',
  발주추천: 'purchase_recommendation_queue',
  요청: 'purchase_requisition',
  발주: 'purchase_order',
  입고: 'goods_receipt',
  무역문서: 'trade_document',
  수입선적: 'import_shipment',
};
```
- **후**:
```ts
const LABELS: Record<string, string> = {
  견적: 'sales_quotation',
  수주: 'sales_order',
  반품: 'sales_return',
  발주추천: 'purchase_recommendation_queue',
  요청: 'purchase_requisition',
  발주: 'purchase_order',
  입고: 'goods_receipt',
  무역문서: 'trade_document',
  수입선적: 'import_shipment',
  샘플요청: 'sample_request',
};
```

### `tests/pg/pgr3_z_registry.test.ts`
- **전**:
```ts
    expect(expected).toHaveLength(233);
...
    expect([...registered].filter((table) => !mapped.has(table)))
      .toEqual(['privacy_request', 'support_access']);
```
- **후**:
```ts
    expect(expected).toHaveLength(237);
...
    expect([...registered].filter((table) => !mapped.has(table)).sort())
      .toEqual(['download_log', 'privacy_request', 'support_access']);
```
*(도메인 지도에 등록된 system_notice(24절)와 sample_request(5절)는 mapped에 포함되어 제외되고, 지도에 미등록된 download_log, privacy_request, support_access 3개 테이블이 정상 단언됨)*

### `REPORT_PGR8-R1.md` (3절)
- **전**:
```markdown
- `tests/pg/pgr3_2_registry.test.ts` + `tests/pg/pgr3_2_flow.test.ts`: 14 passed (14)
- `tests/pg/pgr3_3_registry.test.ts`: 8 passed (8)
- `tests/pg/pgr3_z_registry.test.ts`: 7 passed (7)
```
- **후**:
```markdown
- `tests/pg/pgr3_2_registry.test.ts` + `tests/pg/pgr3_2_flow.test.ts`: pgr3_2_registry는 sample_request의 도메인 지도 미반영으로 R1 단독 단계에서 미통과(통합 단계 PGR9-INT4에서 해결)
- `tests/pg/pgr3_3_registry.test.ts`: 8 passed (8)
- `tests/pg/pgr3_z_registry.test.ts`: 자원 수 및 미등록 목록 미반영으로 R1 단독 단계에서 미통과(통합 단계 PGR9-INT4에서 해결)
```

---

## 3. 최종 등록 자원 수

- **최종 등록 수**: `237`
  - 기준 수: `232`
  - R3 추가 (+1): `system_notice`
  - R4 추가 (+2): `privacy_request`, `support_access`
  - R1 추가 (+1): `sample_request`
  - R2 추가 (+1): `download_log`
  - 합계: 232 + 5 = **237** 확인

---

## 4. verify 각 명령 exit code 및 통과 수 원문

| 검증 명령 | exit code | 결과 요약 |
| :--- | :---: | :--- |
| `npx tsc --noEmit -p .` | 0 | 타입 오류 0건 |
| `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_ tests/pg/pgr8_` | 0 | 58 파일 통과, 286 테스트 통과 |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 개수: 0 (기준선: 0) 통과 |
| `npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0` | 0 | 린트 경고/오류 0건 |

### vitest 실행 출력 원문 요약
```text
 RUN  v4.1.12 A:/lanes/pgr8-r3g

 Test Files  58 passed (58)
      Tests  286 passed (286)
   Start at  06:47:43
   Duration  109.83s (transform 963ms, setup 0ms, import 16.78s, tests 83.39s, environment 5ms)
```

### line-guard 실행 출력 원문
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
