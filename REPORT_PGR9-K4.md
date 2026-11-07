# REPORT_PGR9-K4: 화면 연결 2차·3차(원가·품질·인증) 작업 보고서

## 1. 개요 및 화면·컴포넌트별 결과

- **작업 목적**: `production/costing`, `production/qc`, `production/qc/certifications` 화면 및 관련 공용 컴포넌트(`src/components/costing/**`, `src/components/qms/**`, `src/components/certifications/**`)의 Firestore 및 구 `/api` 호출을 v2 자원 및 엔진 API로 전환하고, 2차/3차 검수 지적 사항(가짜 UUID 제거, 버튼 비활성 및 "선택하세요" 안내, NCR transition 실패 삼킴 수정, 조회 실패 화면 오류 노출, lot_size 기본값 1 제거 등)을 완벽히 해결.
- **화면별 결과 판정**:
  - `src/app/[lang]/production/costing` (원가 관리): **옮김** (표준원가/설정은 v2 자원, 월 실제원가는 `/api/v2/engines/costing` 엔진 API 및 BigInt 연동, 조회 실패 시 화면 오류 노출)
  - `src/app/[lang]/production/qc` (품질 관리): **부분** (QcContent 판정 등록 시 bom_id 필수화, 가짜 UUID 제거, QmsDashboardView 하위 탭 listColumns 정합 완료. 단, QC 판정 결과에 따른 재고/공정 상태 자동 연동 트랜잭션은 백엔드 추가 보강 필요)
  - `src/app/[lang]/production/qc/certifications` (품질 인증서): **부분** (v2 `quality-certificates` 자원 listColumns 기반 조회 및 certNo·sourceId 필수 입력 완료, 가짜 UUID 제거. 단, 파일 첨부 업로드는 PGR7-FILE 파일 API 준비 중으로 보류)

### 컴포넌트별 상태 상세
| 컴포넌트 | 결과 | 설명 |
|---|---|---|
| `MonthlyActualTab.tsx` | 옮김 | BigInt 기반 정밀도 보존 계산, 엔진 API 연동, 조회 실패 시 `costing-fetch-error` 화면 표시 |
| `CostSettingsTab.tsx` | 옮김 | `/api/v2/engines/costing/settings` 및 v2 자원 연결 |
| `StandardCostTab.tsx` | 옮김 | `items` 자원 listColumns 기반 조회 및 표준원가 등록 |
| `QcContent.tsx` | 부분 | `production-orders`, `items` 조회, `bom_id` 미선택 시 버튼 비활성("선택하세요"), 가짜 UUID 제거 |
| `useQmsData.ts` | 옮김 | `any` 제거, 인터페이스 정립, 조회 실패 시 `qms-fetch-error` 화면 오류 전파 |
| `QmsNcrsTab.tsx` | 옮김 | `action_plan` 사용자 필수 입력화(미입력 시 버튼 비활성), transition 실패 시 `.catch` 삼킴 제거 및 오류 토스트 발생 |
| `QmsCapasTab.tsx` | 옮김 | `capas` listColumns 키(`document_no`, `nonconformance_id`, `root_cause`, `action_plan`, `status`, `created_at`)만 렌더 |
| `QmsQueueTab.tsx` | 옮김 | `quality-inspections` listColumns 키만 렌더, 지어낸 필드 배제 |
| `QmsInstrumentsTab.tsx` | 옮김 | `equipment` listColumns 키 렌더, 조회 실패 시 `instruments-fetch-error` 화면 표시 |
| `QmsCalibrationHistory.tsx` | 옮김 | `calibrations` listColumns 키만 렌더 |
| `QmsInspectionEntryModal.tsx` | 옮김 | `lot_size` 기본값 1(`\|\| 1`) 제거 및 입력 필수화, 미제공 시 `qms-lot-size-missing` 경고 및 제출 비활성 |
| `QmsInspectionModal.tsx` | 옮김 | `quality_spec_id`, `source_id` 필수 입력화(미입력 시 "선택하세요" 비활성) |
| `QmsHoldModal.tsx` | 옮김 | `lot_id` 미선택 시 "선택하세요" 비활성 |
| `QmsSpecEditorModal.tsx` | 옮김 | `item_id` 필수 입력화 및 버전 계산 `\|\| 1` 제거 |
| `CertificationModal.tsx` | 부분 | `certNo`, `sourceId` 사용자 필수 입력화(미입력 시 "선택하세요" 비활성), 가짜 UUID 제거, 파일 첨부 준비 중 |
| `CertificationView.tsx` | 부분 | `quality-certificates` 조회 연동, 파일 첨부 기능 대기 중 |

---

## 2. 사용 자원 및 필드 정의 근거

| 자원명 | 정의 파일:줄 | 사용 필드 (listColumns / 엔진 응답 키) |
|---|---|---|
| `quality-specs` | `src/server/resources/domains/quality_finance_quality.ts:40` | `item_id`, `revision`, `valid_from`, `valid_to`, `status`, `created_at` |
| `quality-spec-items` | `src/server/resources/domains/quality_finance_quality.ts:52` | `quality_spec_id`, `sequence_no`, `characteristic`, `lower_limit`, `upper_limit`, `created_at` |
| `quality-inspections` | `src/server/resources/domains/quality_finance_quality.ts:69` | `document_no`, `quality_spec_id`, `source_type`, `source_id`, `lot_id`, `status` |
| `quality-results` | `src/server/resources/domains/quality_finance_quality.ts:90` | `inspection_id`, `spec_item_id`, `measured_value`, `text_value`, `passed`, `created_at` |
| `nonconformances` | `src/server/resources/domains/quality_finance_quality.ts:100` | `document_no`, `inspection_id`, `lot_id`, `description`, `status`, `created_at` |
| `capas` | `src/server/resources/domains/quality_finance_quality.ts:115` | `document_no`, `nonconformance_id`, `root_cause`, `action_plan`, `status`, `created_at` |
| `quality-holds` | `src/server/resources/domains/quality_finance_claims.ts:49` | `lot_id`, `reason`, `placed_at`, `released_at`, `released_by`, `created_at` |
| `calibrations` | `src/server/resources/domains/quality_finance_claims.ts:59` | `instrument_code`, `calibrated_on`, `due_on`, `result`, `certificate_file_id`, `created_at` |
| `quality-certificates` | `src/server/resources/domains/quality_finance_claims.ts:69` | `certificate_no`, `source_type`, `source_id`, `issued_on`, `file_object_id`, `created_at` |
| `equipment` | `src/server/resources/domains/production_planning_equip.ts:21` | `code`, `name`, `equipment_type`, `status` |
| `production-orders` | `src/server/resources/domains/production_planning_order.ts:86` | `document_no`, `item_id`, `bom_id`, `routing_id`, `planned_quantity`, `due_date`, `status` |
| `items` | `src/server/resources/domains/master2_item.ts:17` | `sku`, `name`, `base_uom_id`, `tracking_type` |
| `cost-runs` | `src/server/resources/domains/production_planning_order.ts:148` | `cost_run_id`, `production_order_id`, `component_type`, `amount_krw`, `allocation_basis` |
| `costing engine` | `src/server/engines/costing/read.ts:4-6, 20-25` | `total_actual_cost_krw`, `total_standard_cost_krw`, `total_variance_krw`, `finished_cost_krw`, `wip_cost_krw`, `finished_amount_krw`, `wip_amount_krw`, `standard_amount_krw`, `variance_amount_krw` |

---

## 3. 자원 보강 필요 표

| 화면 컴포넌트 | 필요한 필드 | 옛 근거 파일:줄 | 비고 |
|---|---|---|---|
| `QcContent.tsx` | QC 합격 시 재고 반영 및 불량 시 격리이관 자동 트랜잭션 | `src/app/[lang]/production/qc/components/QcContent.tsx:95` | v2 자원 quality-inspections 등록 외 재고/공정 변동 트랜잭션 보강 필요 |
| `QmsNcrsTab.tsx` | `item_id`, `affected_qty`, `disposition` | `src/components/qms/tabs/QmsNcrsTab.tsx:101-118` | 부적합 품목, 영향 수량 및 처분 결정 이력 필드 부재 |
| `QmsCapasTab.tsx` | `target_date`, `d1_team`, `d3_containment`, `effectiveness_verified` | `src/components/qms/tabs/QmsCapasTab.tsx:89-97, 121-122` | 8D 시정조치 세부 단계(D1/D3/D6/D7), 완료 목표일, 효과성 확인 필드 부재 |
| `QmsQueueTab.tsx` | `item_id`, `lot_size`, `inspection_type` | `src/components/qms/tabs/QmsQueueTab.tsx:97-120` | 검사 대기 품목 ID, 검사 대상 LOT 수량, 입고/공정 검사 유형 필드 부재 |
| `QmsInstrumentsTab.tsx` | `serial`, `location`, `interval_months`, `next_due_at` | `src/components/qms/instruments/QmsInstrumentsTab.tsx:30-35` | 계측기 일련번호, 설치 위치, 교정 주기(월) 및 차기 만기일 필드 부재 |
| `QmsCalibrationHistory.tsx` | `vendor`, `certificate_no`, `note` | `src/components/qms/instruments/QmsCalibrationHistory.tsx:122-132, 156` | 교정 수행 외부 기관명, 성적서 번호, 특이사항 비고 필드 부재 |
| `CertificationView.tsx` | 파일 업로드 API | `src/components/certifications/CertificationModal.tsx:75` | 파일 첨부 API(PGR7-FILE) 준비 중 |

---

## 4. 호출부 전수 확인 (`grep -rn`)

owns 컴포넌트의 외부 호출부를 전수 조사하여 export 시그니처와 props의 호환성을 100% 보존함:

- **`src/components/costing`**:
  - `src/app/[lang]/analytics/bi/components/BiContent.tsx:9`: `import { formatNumber } from '@/components/costing/costFormatters'`
  - `src/app/[lang]/production/costing/page.tsx:4-7`: `import { CostingHeader, CostingTab, CostSettingsTab, StandardCostTab, MonthlyActualTab }`
- **`src/components/qms`**:
  - `src/app/[lang]/production/qc/page.tsx:3`: `import QmsDashboardView from "@/components/qms/QmsDashboardView"`
- **`src/components/certifications`**:
  - `src/app/[lang]/production/qc/certifications/page.tsx:3`: `import CertificationView from "@/components/certifications/CertificationView"`

---

## 5. 구 API 및 Firebase 호출 잔재 검사 (owns 경로)

명령어:
```bash
git grep -En "(@/lib/firebase|from 'firebase|apiFetch\(|fetch\('/api/)" src/components/costing src/components/qms src/components/certifications "src/app/[lang]/production/costing" "src/app/[lang]/production/qc"
```
출력:
```
(0건 - 일치 항목 없음, exit code 1)
```
→ 대상 경로 내에 옛 Firebase SDK, 구 `apiFetch`, 구 `/api` 호출이 0건임.

---

## 6. 금지 패턴 grep 검사 (PLAN.md 3차 verify)

명령어:
```bash
! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *(null|\(\{ *rows)" src/components/costing src/components/qms src/components/certifications "src/app/[lang]/production/costing" "src/app/[lang]/production/qc" --include=*.ts --include=*.tsx --exclude-dir=__tests__
```
출력:
```
(0건 - 일치 항목 없음, grep exit code 1 -> ! grep exit code 0)
```
→ 가짜 UUID(`'00000000-...'`), 기본값 `|| 1`, 실패 삼킴(`catch(() => null`, `catch(() => ({ rows: [] }))`) 전면 제거 완료.

---

## 7. 검증 (Verify) 실행 결과

| 검증 단계 | 실행 명령어 | 결과 (Exit Code) |
|---|---|---|
| 타입 검사 | `npx tsc --noEmit -p .` | **PASS (0)** |
| UI 단위 테스트 | `npx vitest run -c vitest.ui.config.mts` | **PASS (0)** (13 files, 70 tests passed) |
| 라인 가드 (200줄) | `node scripts/harness/line-guard.mjs` | **PASS (0)** (200줄 초과 파일 0개) |
| 코드 스타일 검사 | `npx eslint src/components/costing src/components/qms src/components/certifications "src/app/[lang]/production/costing" "src/app/[lang]/production/qc" --ext .ts,.tsx --max-warnings=0` | **PASS (0)** (0 errors, 0 warnings) |
| 금지 패턴 방지 | `! grep -rnE "0{8}-0{4}-0{4}\|\|\| *1\b\|catch\(\(\) *=> *(null\|\(\{ *rows)" ...` | **PASS (0)** (0 matches) |

### Vitest 세부 결과 (전체 통과)
- `src/app/[lang]/production/qc/__tests__/qc.ui.test.tsx` (2 passed)
- `src/app/[lang]/production/qc/__tests__/qmsTabs.ui.test.tsx` (6 passed)
- `src/app/[lang]/production/qc/__tests__/qmsThirdRound.ui.test.tsx` (2 passed - QmsDashboardView 에러 노출, CertificationModal 입력 검증 및 전송)
- `src/app/[lang]/production/qc/__tests__/qmsThirdTabs.ui.test.tsx` (3 passed - QmsNcrsTab action_plan 필수화 및 실패 토스트, QmsInstrumentsTab 에러 노출, QmsInspectionEntryModal lot_size 누락 경고 및 비활성)
- `src/app/[lang]/production/costing/__tests__/costing.ui.test.tsx` (3 passed - StandardCostTab, MonthlyActualTab 실행 및 BigInt 정밀도 계산)
- `src/app/[lang]/production/costing/__tests__/costingError.ui.test.tsx` (1 passed - MonthlyActualTab 원가 계산 실패 노출)
- `src/components/costing/costingComponents.test.ts` (1 passed)
- `src/components/qms/qmsDashboardData.test.ts` (20 passed)
- `src/components/qms/tabs/qmsCapa.logic.test.ts` (10 passed)
- `src/components/qms/tabs/qmsSqm.logic.test.ts` (7 passed)
- `src/components/certifications/CertificationComponents.test.ts` (7 passed)
- 기타 2개 테스트 파일 통과
- **총합**: 13개 테스트 파일, 70개 테스트 통과 (0 failed).
