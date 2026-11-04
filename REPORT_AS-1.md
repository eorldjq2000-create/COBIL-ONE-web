# REPORT AS-1 — 사후관리(AS) 백엔드 코어 및 API

## 1. 수정 및 생성 파일 목록 (owns 대조)

### owns 계약 대상:
- `src/lib/service/**`
- `src/services/service/**`
- `src/app/api/service/**`
- `REPORT_AS-1.md`

### 실제 생성 파일 (전체 <= 199행 준수):
- `src/lib/service/types.ts` (96줄) — AS 티켓 상태/유형, 부품 라인, 비용 정산, 보증 판정 모델 타입
- `src/lib/service/ticketTransitions.ts` (37줄) — 상태 전이 순수 함수 (`canTransitionTicket`, 유효 전이 제어)
- `src/lib/service/warrantyJudge.ts` (42줄) — 시리얼 대장 기준 보증 만료일/출하일 기반 무상/유상 판정 순수 함수
- `src/lib/service/recurrence.ts` (24줄) — 동일 시리얼 90일 이내 재고장 감지 순수 함수 (`checkRecurrence`)
- `src/lib/service/chargeCalculator.ts` (35줄) — 부품비/공임비/출장비 합산 및 VAT 10% 원단위 절사(`Math.floor`) 계산 함수
- `src/lib/service/photoHelper.ts` (32줄) — 고장/수리 전후 사진 업로드 키 생성 및 포맷/용량(10MB) 검증 헬퍼
- `src/services/service/ticketNumber.ts` (26줄) — 접수번호 채번 서비스 (`AS-YYYYMMDD-XXXX`)
- `src/services/service/ticketCreateService.ts` (111줄) — AS 티켓 접수 트랜잭션, 시리얼 보증 자동 조회 및 90일 재고장 플래그 설정
- `src/services/service/ticketLifecycleService.ts` (75줄) — 기사 배정, 수리 완료 전이 및 WORM 감사로그 연동
- `src/services/service/ticketPartsService.ts` (110줄) — 수리 부품 출고 트랜잭션 (`applyStockChangeInTx` 원자적 재고 차감)
- `src/services/service/ticketChargeService.ts` (91줄) — 유상 수리 청구, `assertMonthOpen` 회계 마감 검증, 매출채권(AR) 및 회계 분개 연동
- `src/services/service/ticketQueries.ts` (95줄) — 상태별/시리얼별/기간별 티켓 목록 및 통계 집계 조회
- `src/services/service/ticketService.ts` (6줄) — 서비스 통합 export 모듈
- `src/app/api/service/tickets/route.ts` (78줄) — GET(티켓 목록 조회), POST(AS 접수 등록)
- `src/app/api/service/tickets/[id]/route.ts` (28줄) — GET(단일 티켓 상세 조회)
- `src/app/api/service/tickets/[id]/assign/route.ts` (46줄) — POST(담당 엔지니어 배정)
- `src/app/api/service/tickets/[id]/parts/route.ts` (54줄) — POST(수리 소요 부품 출고 및 재고 차감)
- `src/app/api/service/tickets/[id]/complete/route.ts` (45줄) — POST(수리 내용 기록 및 완료 처리)
- `src/app/api/service/tickets/[id]/charge/route.ts` (56줄) — POST(유상 수리비 청구 및 회계 연동)
- `src/app/api/service/tickets/stats/route.ts` (25줄) — GET(상태별 현황 카운트 통계)
- `src/app/api/service/warranty/route.ts` (31줄) — GET(시리얼 번호 기반 보증 상태 조회)
- `src/lib/service/chargeCalculator.test.ts` (42줄) — 비용 계산 단위 테스트
- `src/lib/service/recurrence.test.ts` (46줄) — 90일 재고장 감지 단위 테스트
- `src/lib/service/warrantyJudge.test.ts` (55줄) — 보증 만료 판정 단위 테스트
- `src/lib/service/photoHelper.test.ts` (48줄) — 사진 키 및 검증 단위 테스트
- `src/lib/service/ticketTransitions.test.ts` (37줄) — 상태 전이 허용/거부 단위 테스트
- `src/services/service/ticketService.test.ts` (133줄) — 부품 출고 재고 차감 및 청구 마감 검증 통합 모의 테스트
- `src/app/api/service/tickets/serviceApi.test.ts` (104줄) — 티켓 목록/접수/상세/보증 API 테스트
- `src/app/api/service/tickets/actionsApi.test.ts` (141줄) — 배정/부품/완료/청구/통계 API 테스트

## 2. 검증 (verify) 실제 실행 결과 및 종료 코드

### 1) 단위 및 통합 테스트 (Vitest)
```bash
npx.cmd vitest run src/lib/service src/services/service src/app/api/service
```
- 결과: **8 passed (8), 29 tests passed (29)**
- 종료 코드: `0`

### 2) ESLint 검사
```bash
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/service src/services/service src/app/api/service
```
- 결과: **0 warnings, 0 errors**
- 종료 코드: `0`

### 3) 코드 길이 제한 (line-guard)
```bash
node scripts/harness/line-guard.mjs
```
- 결과: `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0) PASS`
- 종료 코드: `0`

### 4) KST 가드 (kst-guard)
```bash
node scripts/harness/kst-guard.mjs
```
- 결과: `[kst-guard] 실측치: A=82, B=2, C=1 / 기준선: A=82, B=2, C=1 PASS`
- 종료 코드: `0`

### 5) 에러 누출 가드 (error-leak-guard)
```bash
node scripts/harness/error-leak-guard.mjs
```
- 결과: `[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94) PASS`
- 종료 코드: `0`

### 6) TypeScript 타입 체크
```bash
npx.cmd tsc --noEmit
```
- 결과: 에러 0건 (성공)
- 종료 코드: `0`

## 3. 세부 설계 및 계약 이행 내용

1. **상태 전이 테이블 (State Transition Table)**:
   - 전이 순서: `RECEIVED(접수)` → `ASSIGNED(배정)` → `IN_PROGRESS(수리중)` → `REPAIRED(수리완료)` → `BILLED(청구완료)` → `CLOSED(종결)`
   - 접수 및 수리 완료 전 단계에서 `CANCELLED(취소)` 허용.
   - 역방향 또는 건너뛰기 전이 시도시 명확한 에러 반환.
2. **시리얼 연동 보증 판정**:
   - `Companies/{cc}/Serials/{serialNo}` (및 `SerialLedger`) 문서를 조회하여 `warranty_end` 또는 출하일자 + 보증기간(개월) 대조.
   - 접수 일자가 보증 기간 내인 경우 무상(`IN_WARRANTY`), 경과한 경우 유상(`OUT_OF_WARRANTY`) 자동 판정.
   - 고객 과실 여부에 따른 강제 유상 전환 지원.
3. **90일 이내 재고장 감지**:
   - 동일 시리얼 번호로 과거 완료된 티켓 중 90일 이내 이력이 존재하면 `is_recurring: true` 및 직전 티켓 번호 연결.
4. **부품 출고 및 재고 차감 연동**:
   - `ticketPartsService`에서 기존 `applyStockChangeInTx` 함수를 트랜잭션 내에서 직접 재사용.
   - 단품 재고 수량(`quantity` 및 `itemExtra.qty`)을 차감하고 부품 출고 이력을 티켓 내 `parts` 배열에 누적.
5. **유상 수리 청구 및 회계/AR 연동**:
   - 부품비, 공임비, 출장비의 합산에 부가세 10%(`Math.floor`)를 적용하여 원단위 절사 계산.
   - `assertMonthOpen`을 호출하여 해당 월 회계 장부 마감 여부를 사전 검증 (마감 시 400 반환).
   - `Companies/{cc}/JournalEntries` 분개 전표 생성 및 `Companies/{cc}/Receivables` 매출채권 원장에 동시 반영.
6. **사진 업로드 헬퍼**:
   - 고장 증상 및 수리 완료 사진용 스토리지 경로 규격화 (`service/{cc}/{ticketId}/{prefix}_{uuid}.{ext}`).
   - 파일 크기(10MB) 및 허용 이미지 MIME(`image/jpeg`, `image/png`, `image/webp`) 검증.

## 4. 미수행 항목 및 범위 밖 사항
- 없음. AS-1 명세의 모든 백엔드 기능이 구현 및 검증 완료되었습니다.
