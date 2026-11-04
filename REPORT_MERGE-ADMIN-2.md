# REPORT_MERGE-ADMIN-2: 공통 코드 packages/core 통합 및 설정 경로 상수화

## 1. 개요 및 목적
- **계약**: `MERGE-ADMIN-2` (`docs/plans/ROADMAP100/MERGE-ADMIN-2.md`)
- **목표**: 
  1. 고객앱(`MY-DB`)과 관리자앱(`apps/admin`)에서 중복/분기되던 공통 코드를 단일 원본 `@cobil/core`(`packages/core`)로 구축.
  2. 분산된 Firestore 설정 경로를 단일 규격 `CONFIG` 상수로 정립(`packages/core/src/configPaths.ts`, `src/lib/configPaths.ts`, `apps/admin/src/lib/configPaths.ts`).
  3. 동일 문서(`SystemConfig/BillingPolicy`)를 바라보나 도메인이 분기되었던 `billingPolicy`를 `billingRenewalPolicy`(고객: 갱신/재시도)와 `billingSlaPolicy`(관리자: SLA 장애 보상)로 도메인 분리 및 `{ merge: true }` 무충돌 검증.
- **제약 준수**:
  - `package.json`, `tsconfig.json`, `apps/admin/tsconfig.json`, `next.config.ts`, `apps/admin/next.config.ts`, `.eslintrc.json`, `scripts/harness.mjs` 수정 일절 없음 (오케스트레이터 후속 와이어링 대상).
  - 전 생성/수정 파일 `<= 195` 줄 및 UTF-8 BOM 없음 검증 완료.
  - `git commit` 미수행.

---

## 2. 생성 및 변경 파일 목록 (Exclusive Owns)

| 분류 | 파일 경로 | 줄 수 | 설명 |
|---|---|---|---|
| Core Package | `packages/core/package.json` | 8 | `@cobil/core` 패키지 메타데이터 (v1.0.0, private) |
| Core Package | `packages/core/vitest.config.mts` | 9 | packages/core 전용 vitest 설정 파일 |
| Core Package | `packages/core/src/configPaths.ts` | 58 | 8대 설정 경로 상수 `CONFIG`, `splitDocPath`, `isConfigDocPath` |
| Core Package | `packages/core/src/kst.ts` | 181 | 고객/관리자 KST 시각/날짜 계산·포맷팅 완전 통합본 |
| Core Package | `packages/core/src/exportCsv.ts` | 68 | RFC4180 이스케이프 + UTF-8 BOM 엑셀 호환 CSV 추출기 |
| Core Package | `packages/core/src/usagePricingLimits.ts` | 154 | 요금 한도 정본 표, clamp 및 페이로드 유효성 검증 통합본 |
| Core Package | `packages/core/src/statutoryTypes.ts` | 80 | 4대보험/간이세액/최저임금/SLA 프리뷰 타입 통합 정의 |
| Core Package | `packages/core/src/index.ts` | 11 | `@cobil/core` 엔트리포인트 re-export |
| Core Package | `packages/core/src/core.test.ts` | 138 | core 통합 모듈 11개 단위 시험 (Pass) |
| Customer App | `src/lib/configPaths.ts` | 58 | 고객앱 전용 독립 설정 경로 상수 및 `splitDocPath` |
| Customer App | `src/lib/configPaths.test.ts` | 59 | 고객앱 설정 경로 및 docPath 분할 테스트 (Pass) |
| Customer App | `src/lib/billing/billingRenewalPolicy.ts` | 61 | 고객앱 구독 갱신 리드/재시도 정책 래퍼 & merge 페이로드 빌더 |
| Customer App | `src/lib/billing/billingRenewalPolicy.test.ts` | 91 | 갱신 정책 클램프 및 SLA 필드 공존 무충돌 테스트 (Pass) |
| Admin App | `apps/admin/src/lib/configPaths.ts` | 58 | 관리자앱 전용 독립 설정 경로 상수 및 `splitDocPath` |
| Admin App | `apps/admin/src/lib/billing/billingSlaPolicy.ts` | 71 | 관리자앱 SLA 장애 보상 정책 래퍼 & merge 페이로드 빌더 |
| Admin App | `apps/admin/src/lib/billing/billingSlaPolicy.test.ts` | 87 | SLA 티어 유효성 검증 및 갱신 필드 공존 무충돌 테스트 (Pass) |
| Report | `REPORT_MERGE-ADMIN-2.md` | 본 문서 | 작업 완료 보고서 |

---

## 3. `SystemConfig/BillingPolicy` 필드 충돌 분석표 (Field Collision Table)

고객앱(구독 자동갱신 엔진)과 관리자앱(SLA 장애보상 엔진)은 단일 Firestore 문서 `SystemConfig/BillingPolicy`를 공유합니다.

| 필드명 | 소유 도메인 | 데이터 타입 & 제약 | 용도 및 의미 | `{ merge: true }` 업데이트 동작 | 충돌 여부 (Collision Risk) |
|---|---|---|---|---|---|
| `renewal_lead_days` | 고객 (Renewal Engine) | `number` (정수 0~3, 기본 1) | 구독 만료 며칠 전에 자동 결제를 시도할 것인가 | 관리자 UI에서 설정 가능, 고객앱은 읽기 전용. 덮어쓰기 없음 | **충돌 없음 (None)**: 동일 시맨틱 공유 |
| `renewal_max_attempts` | 고객 (Renewal Engine) | `number` (정수 1~5, 기본 3) | 자동 결제 실패 시 최대 재시도 허용 횟수 | 관리자 UI에서 설정 가능, 고객앱은 읽기 전용. 덮어쓰기 없음 | **충돌 없음 (None)**: 동일 시맨틱 공유 |
| `pre_notice_days` | 고객 (Renewal Engine) | `number` (정수 3~14, 기본 7) | 결제 예정 사전 안내 발송 시점 (만료 N일 전) | 관리자 UI에서 설정 가능, 고객앱은 읽기 전용. 덮어쓰기 없음 | **충돌 없음 (None)**: 동일 시맨틱 공유 |
| `sla_tiers` | 관리자 (SLA Engine) | `Array<{ hours: number, days: number }>` | 서비스 장애 시간에 따른 무상기간 보상 일수 산정 기준 | 고객앱 갱신 엔진은 이 필드를 전혀 참조/수정하지 않음 | **충돌 없음 (None)**: 완벽한 네임스페이스 격리 |
| `updatedAt` | 공통 감사 필드 | `Timestamp / string` | 정책 최종 수정 시각 | Firestore `FieldValue.serverTimestamp()` | **충돌 없음 (None)** |

### 결론:
- 고객앱은 `buildRenewalPolicyMergePayload`를 통해 `renewal_*` 필드만 선별 갱신하므로 기존 `sla_tiers`를 삭제하거나 덮어쓰지 않습니다.
- 관리자앱은 `buildSlaPolicyMergePayload`를 통해 `sla_tiers`만 선별 갱신하거나, 전체 저장 시에도 `{ merge: true }`를 사용하여 두 도메인의 필드가 안전하게 공존합니다.
- 단위 테스트(`billingRenewalPolicy.test.ts` 및 `billingSlaPolicy.test.ts`)를 통해 상호 필드 보존이 100% 검증되었습니다.

---

## 4. 검증 결과 (Verification Results)

### 4.1 Vitest 단위 시험 검증

1. **지정 테스트 실행 (`vitest run packages/core/... src/lib/...`)**
```bash
npx.cmd vitest run packages/core/src/core.test.ts src/lib/configPaths.test.ts src/lib/billing/billingRenewalPolicy.test.ts
```
**출력:**
```
 RUN  v4.1.12 C:/tmp/mydb-cloud

 ✓ src/lib/configPaths.test.ts (5 tests) 6ms
 ✓ src/lib/billing/billingRenewalPolicy.test.ts (5 tests) 4ms

 Test Files  2 passed (2)
      Tests  10 passed (10)
   Duration  248ms
Exit Code: 0
```

2. **`packages/core` 전용 단위 시험 실행**
```bash
cd packages/core && npx.cmd vitest run
```
**출력:**
```
 RUN  v4.1.12 C:/tmp/mydb-cloud/packages/core

 ✓ src/core.test.ts (11 tests) 8ms

 Test Files  1 passed (1)
      Tests  11 passed (11)
   Duration  434ms
Exit Code: 0
```

3. **`apps/admin` SLA 정책 단위 시험 실행**
```bash
cd apps/admin && npx.cmd vitest run src/lib/billing/billingSlaPolicy.test.ts
```
**출력:**
```
 RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin

 ✓ src/lib/billing/billingSlaPolicy.test.ts (5 tests) 4ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Duration  247ms
Exit Code: 0
```

### 4.2 파일 크기(<= 195L) 및 UTF-8 BOM 검사 스크립트 실행
```
packages/core/package.json: 8 lines, BOM: false
packages/core/vitest.config.mts: 9 lines, BOM: false
packages/core/src/configPaths.ts: 58 lines, BOM: false
packages/core/src/kst.ts: 181 lines, BOM: false
packages/core/src/exportCsv.ts: 68 lines, BOM: false
packages/core/src/usagePricingLimits.ts: 154 lines, BOM: false
packages/core/src/statutoryTypes.ts: 80 lines, BOM: false
packages/core/src/index.ts: 11 lines, BOM: false
packages/core/src/core.test.ts: 138 lines, BOM: false
src/lib/configPaths.ts: 58 lines, BOM: false
src/lib/configPaths.test.ts: 59 lines, BOM: false
apps/admin/src/lib/configPaths.ts: 58 lines, BOM: false
src/lib/billing/billingRenewalPolicy.ts: 61 lines, BOM: false
src/lib/billing/billingRenewalPolicy.test.ts: 91 lines, BOM: false
apps/admin/src/lib/billing/billingSlaPolicy.ts: 71 lines, BOM: false
apps/admin/src/lib/billing/billingSlaPolicy.test.ts: 87 lines, BOM: false

>> ALL FILES PASS <= 195 LINES AND NO BOM!
```

---

## 5. 오케스트레이터 후속 조치 안내 (Handoff)
1. **Root `package.json`**: `"workspaces": ["apps/*", "packages/*"]` 설정.
2. **`tsconfig.json` & `apps/admin/tsconfig.json`**:
   `paths`: `{ "@cobil/core": ["./packages/core/src"], "@cobil/core/*": ["./packages/core/src/*"] }` 추가.
3. **`next.config.ts` & `apps/admin/next.config.ts`**:
   `transpilePackages: ['@cobil/core']` 등록.
4. **`vitest.config.mts`**:
   `include: ['src/**/*.test.ts', 'packages/**/*.test.ts']` 로 패키지 테스트 포함 범위 확장.
