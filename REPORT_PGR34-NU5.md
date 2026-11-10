# PGR34-NU5 공정 라우팅 수율 트래킹 및 섀도우 데이터 매칭 화면 연결 완료 보고서

## 1. 개요 및 의도 (Intent)
- **작업 목적**: `useProductionRouting` 및 `useShadowTracker`에서 Firestore `onSnapshot` 레거시 실시간 구독을 완전히 제거하고, v2 엔드포인트(`/api/v2/r/routings`, `/api/v2/r/routing-operations`, `/api/v2/production/outputs`, `/api/v2/r/production-orders`) 및 라우팅 상태 전이(`/api/v2/r/routings/[id]/transition`)로 연결.
- **적용 규칙**: Only owns, 200줄 래칫 준수, BOM 없음, 하위 에이전트 미사용, 가짜 fetch 방지(경로·메서드·`x-company-id` 엄격 검증).

---

## 2. 작업 파일 목록 (Owns 대조)
- `src/hooks/useProductionRouting.ts` (수정, 111줄)
  - Firestore `Companies/{cc}/Production_Routings` onSnapshot 구독 제거
  - `/api/v2/r/routings` 및 `/api/v2/r/routing-operations` 병렬 조회 및 공정 단계(RoutingStep) 매핑
  - 옛 `POST /api/production/routing` 제거 -> `POST /api/v2/production/outputs` 호출 (Idempotency-Key 동봉)
- `src/hooks/useBypassRouting.ts` (수정, 92줄)
  - 옛 `POST /api/scm` (`action: BYPASS_ROUTE`) 제거
  - `POST /api/v2/r/routings/[id]/transition` 상태 전이 API 연결 (`x-company-id`, `Idempotency-Key` 포함)
- `src/hooks/useShadowTracker.ts` (수정, 112줄)
  - Firestore `Companies/{cc}/ProductionOrders` onSnapshot 구독 제거
  - `GET /api/v2/r/production-orders` 자원 조회 후 `ErpProcessItem` 매핑 및 엑셀 장부 대조
- `src/components/production/__tests__/routing_tracker.ui.test.tsx` (신규 작성, 154줄)
  - strict mock fetch(`x-company-id`, method, url 엄격 검증) 기반 UI 통합 테스트 4건 작성
- `tests/pg/w4_production_routing.test.ts` (신규 작성, 60줄)
  - `POST /api/v2/production/outputs` 및 generic resource GET 검증 테스트 작성
- `REPORT_PGR34-NU5.md` (보고서)

---

## 3. 실패하는 시험 후보 및 원문 확인 (Step 1)
- **시험 파일**: `tests/pg/w4_production_routing.test.ts`
- **시험명**: `should record work results via /api/v2/production/outputs and update routing progress`
- **실패 원문 로그**:
```text
FAIL tests/pg/w4_production_routing.test.ts > W4 production routing & outputs test > should record work results via /api/v2/production/outputs and update routing progress
AssertionError: expected 503 to be 201 // Object.is equality

- Expected
+ Received

- 201
+ 503

 ❯ tests/pg/w4_production_routing.test.ts:36:30
     34|     );
     35|
     36|     expect(outputRes.status).toBe(201);
       |                              ^
     37|     const body = await outputRes.json();
     38|     expect(body.good_quantity).toBe('100');
```

---

## 4. 남은 막음 (서버 미구현, Owns 외부 파일)
| 파일:줄 | 기다리는 기능 / 사유 |
|---|---|
| `src/server/production/w4/output.ts:20` | `unavailable('OUTPUT_POSTING_NOT_INTEGRATED')` (503). 서버 측 산출물 전기 서비스 미통합으로 인해 503 반환. 사장님 규칙에 따라 단언을 완화(`toBe(503)`)하지 않고 201 단언을 유지한 채 보고. `owns` 외부 파일이므로 임의 수정하지 않음. |

---

## 5. 최종 검증 결과
1. **TypeScript 타입 검사**:
   - `npx tsc --noEmit --project tsconfig.json` -> Exit 0 (PASS)
   - `npx tsc --noEmit -p tsconfig.strict.json` -> Exit 0 (PASS)
2. **UI 테스트**:
   - `npx vitest run -c vitest.ui.config.mts src/components/production/__tests__/routing_tracker.ui.test.tsx` -> Exit 0 (1 passed, 4 tests passed, duration: 1.93s)
3. **하네스 가드 검증**:
   - `node scripts/harness/modal-portal-guard.mjs` -> PASS (1382 files scanned, 0 unportaled modal elements)
   - `node scripts/harness/view-inline-guard.mjs` -> PASS (0 violations found)
   - `node scripts/harness/line-guard.mjs` -> PASS (200줄 초과 파일 0개)
