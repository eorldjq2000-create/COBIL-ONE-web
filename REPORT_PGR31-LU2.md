# PGR31-LU2 이행 보고서: 출하 대시보드 및 실시간 목록 Firestore 탈피 (L-U2)

## 1. 개요 및 계약 이행 사실
- **Intent**: PGR31-LU2 — 조사 보고서의 `L-U2` 절을 그대로 이행하여 `orders/shipments` 화면의 Firestore `subscribeScoped` 구독을 완전히 제거하고 `v2List('shipments')` + `useV2Realtime(cc, ['shipment'], refetch)` 체계로 실시간 전환.
- **소유권(`owns`) 준수**: PLAN.md에 정의된 `owns` 파일 외 수정 0건.
- **200줄 래칫 준수**: 모든 수정 및 신규 파일 200줄 이하 (전체 파일 199줄 이하).
- **포그라운드 검증**: 관련 시험 및 타입 검사, 모달/뷰 가드 포그라운드 실행 및 통과 완료.
- **BOM 방지**: UTF-8 without BOM 저장.

---

## 2. 데이터 출처 전환 대응표 (조사 보고서 D.1-L 대조)
| 화면 / 컴포넌트 | 이전 데이터 출처 | 신규 v2 데이터 체계 | 상태 |
| :--- | :--- | :--- | :---: |
| `ShipmentsContent.tsx` | Firestore 직접 실시간 구독:<br>`Companies/{cc}/Shipments` (`subscribeScoped`) | `v2List('shipments', { limit: 200 }, { companyId: cc })`<br>+ `useV2Realtime(cc, ['shipment'], fetchShipments)` | 전환 완료 |
| `ShipmentsKpiCards.tsx` | props 계산 (`kpiCounts`) | v2 `app.shipment` 상태(`PLANNED`, `INSTRUCTED`, `PICKED`, `SHIPPED`, `DELIVERED`, `CANCELLED`) 정합 매핑 | 전환 완료 |
| `ShipmentsTable.tsx` | props 수신 렌더링 | v2 스키마(`document_no`, `carrier_id`, `tracking_no`, `status`) 행 매핑 | 전환 완료 |
| `ShipmentStatusBadge.tsx` | 레거시 상태 뱃지 | `PLANNED`, `INSTRUCTED`, `PICKED` 상태 및 다국어(i18n) 키 추가 | 전환 완료 |
| `ShipmentsHeader.tsx` | 라우팅 버튼 | 기존 완료 유지 (Firestore 참조 없음) | 완료 |

---

## 3. 실패하는 시험 후보 (1단계 사전 검증 로그)

수정 전 `ShipmentsContent`가 여전히 Firestore `subscribeScoped`를 호출하고 `v2List` 및 `useV2Realtime`을 호출하지 않는 상태에서 사전 시험을 실행하여 실패를 확인하였습니다.

### 실행 명령어
```bash
npx vitest run src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts
```

### 실패 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu2

 ❯ src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts (13 tests | 2 failed) 53ms
     × ShipmentsContent 컴포넌트 마운트 시 Firestore 구독 함수가 호출되지 않고 v2List가 호출된다 35ms
     × Supabase Realtime 신호 수신 시 출하 목록이 갱신되어 최신 송장 번호가 렌더링된다 10ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts > ShipmentsContent v2 migration > ShipmentsContent 컴포넌트 마운트 시 Firestore 구독 함수가 호출되지 않고 v2List가 호출된다
 FAIL  src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts > ShipmentsContent v2 migration > Supabase Realtime 신호 수신 시 출하 목록이 갱신되어 최신 송장 번호가 렌더링된다
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 Test Files  1 failed (1)
      Tests  2 failed | 11 passed (13)
   Start at  11:07:29
   Duration  9.81s (transform 1.22s, setup 0ms, import 4.75s, tests 53ms, environment 4.31s)
```

---

## 4. 작업 내용 및 코드 정합

1. **`ShipmentsContent.tsx`**:
   - `firebase/firestore`의 `collection`, `query`, `orderBy`, `limit` 및 `@/lib/firebase`의 `db` 완전 제거.
   - `@/lib/branch/clientScope`의 `subscribeScoped` 완전 제거.
   - `v2List('shipments', { limit: 200 }, { companyId: cc })` 비동기 조회 함수 `fetchShipments` 구현.
   - `useV2Realtime(cc, ['shipment'], fetchShipments)` 구독 훅 연결.
   - API 응답 DTO를 `Shipment` 인터페이스로 안전하게 매핑 (`document_no`, `carrier_id`, `tracking_no` 등).

2. **`ShipmentsKpiCards.tsx`**:
   - v2 `app.shipment` 스키마 상태(`PLANNED`, `INSTRUCTED`, `PICKED`)를 KPI 집계 시 `READY`로 정합 매핑.

3. **`ShipmentsTable.tsx`**:
   - 송장 ID: `(s as any).document_no || s.shipment_no` 지원.
   - 배송 택배사: `(s as any).carrier_id || getCarrier(s)` 지원.
   - 운송장 번호: `(s as any).tracking_no || getTracking(s)` 지원.

4. **`ShipmentStatusBadge.tsx`**:
   - v2 상태 `PLANNED`, `INSTRUCTED`, `PICKED` 뱃지 스타일 및 다국어 `t()` 레이블 추가.

5. **`tests/e2e/w4/l_shipments_dashboard.spec.ts`**:
   - 출하 대시보드 진입 시 `GET` 메서드 및 `x-company-id` 헤더 조건부 성공 반환 E2E 시나리오 신설 (무분별한 mock 성공 방지 및 규칙 준수).

---

## 5. 소유 파일 (`owns`) 목록 및 줄 수 검증 (200줄 래칫)
| 파일 경로 | 구분 | 줄 수 | 판정 |
| :--- | :---: | :---: | :---: |
| `src/app/[lang]/orders/shipments/page.tsx` | 기존 | 11줄 | PASS |
| `src/app/[lang]/orders/shipments/components/ShipmentsContent.tsx` | 수정 | 77줄 | PASS |
| `src/app/[lang]/orders/shipments/components/ShipmentsHeader.tsx` | 기존 | 32줄 | PASS |
| `src/app/[lang]/orders/shipments/components/ShipmentsKpiCards.tsx` | 수정 | 33줄 | PASS |
| `src/app/[lang]/orders/shipments/components/ShipmentsTable.tsx` | 수정 | 144줄 | PASS |
| `src/app/[lang]/orders/shipments/components/ShipmentStatusBadge.tsx` | 수정 | 77줄 | PASS |
| `src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts` | 수정 | 116줄 | PASS |
| `tests/e2e/w4/l_shipments_dashboard.spec.ts` | 신설 | 50줄 | PASS |

모든 파일이 199줄 이하로 200줄 래칫 기준을 철저히 충족합니다.

---

## 6. 최종 검증 결과 (포그라운드 실행 로그)

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
- 실행 명령: `npx tsc --noEmit`
- 결과: **exit code 0** (오류 0건)

### 2) 관련 Vitest 단위/컴포넌트 시험
- 실행 명령: `npx vitest run src/app/[lang]/orders/shipments/components/shipmentRowActions.logic.test.ts`
- 결과: **exit code 0** (13 passed)
```text
 RUN  v4.1.12 A:/lanes/pgr31-lu2

 Test Files  1 passed (1)
      Tests  13 passed (13)
   Start at  11:11:25
   Duration  2.62s (transform 546ms, setup 0ms, import 1.22s, tests 76ms, environment 1.11s)
```

### 3) 모달 포탈 및 인라인 뷰 가드
- 실행 명령: `node scripts/harness/modal-portal-guard.mjs; node scripts/harness/view-inline-guard.mjs`
- 결과: **exit code 0**
```text
[Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
PASS view-inline guard: 0 violations found
```

### 4) 로컬 Postgres 접속 상태 확인
- 대상: `127.0.0.1:5432`
- 결과: `TcpTestSucceeded : True` (정상 수신 중)
