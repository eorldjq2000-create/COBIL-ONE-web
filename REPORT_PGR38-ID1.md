# REPORT — PGR38-ID1 생산/MRP/MPS 핵심 쓰기 및 멱등키 보호

## 1. 사전 실패 시험 확인 (Step 1 원문)

신규 작성된 `src/lib/v2/__tests__/idem_b1.ui.test.tsx`를 구현 전 상태에서 실행하여 실패함을 확인했습니다.

```
 RUN  v4.1.12 A:/lanes/pgr38-id1

 ❯ src/lib/v2/__tests__/idem_b1.ui.test.tsx (3 tests | 2 failed) 243ms
       × (a) first call fails (ok:false) and retry sends the SAME Idempotency-Key; (c) key is non-empty 120ms
       × (a) first call fails and retry sends the SAME Idempotency-Key, and (c) key is non-empty 32ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/lib/v2/__tests__/idem_b1.ui.test.tsx > PGR38-ID1 Idempotency Key UI Tests > BomPageClient handleBackfill idempotency > (a) first call fails (ok:false) and retry sends the SAME Idempotency-Key; (c) key is non-empty
AssertionError: expected 'd5a6f7f2-ec7a-4e0b-a7f0-3da09010f447' to be '20afdf52-312d-4b2f-9ba2-b9f3524ede3e' // Object.is equality

Expected: "20afdf52-312d-4b2f-9ba2-b9f3524ede3e"
Received: "d5a6f7f2-ec7a-4e0b-a7f0-3da09010f447"

 ❯ src/lib/v2/__tests__/idem_b1.ui.test.tsx:85:25
     83|       await waitFor(() => expect(keys.length).toBe(2));
     84|       const secondKey = keys[1];
     85|       expect(secondKey).toBe(firstKey); // (a) same key on retry
       |                         ^
     86|     });
     87|

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/lib/v2/__tests__/idem_b1.ui.test.tsx > PGR38-ID1 Idempotency Key UI Tests > MpsContent handleConfirmMps idempotency > (a) first call fails and retry sends the SAME Idempotency-Key, and (c) key is non-empty
AssertionError: expected '' to be truthy

- Expected:
true

+ Received:
""

 ❯ src/lib/v2/__tests__/idem_b1.ui.test.tsx:162:24
    160|       await waitFor(() => expect(keys.length).toBe(1));
    161|       const firstKey = keys[0];
    162|       expect(firstKey).toBeTruthy(); // (c) non-empty
       |                        ^
    163|
    164|       // 2nd click -> retry

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯

 Test Files  1 failed (1)
      Tests  2 failed | 1 passed (3)
```

---

## 2. 고친 호출부 표 (파일:줄 | 전 | 후)

| 파일:줄 (변경 후) | 메서드 & 경로 | 전 (Before) | 후 (After) |
|---|---|---|---|
| `src/app/[lang]/production/bom/components/BomPageClient.tsx:93` | `POST /api/v2/production/eco` | `v2Fetch` 호출 시 `Idempotency-Key` 미지정 (호출마다 새 UUID 생성) | `backfillIdemRef` 적용, 실패 시 동일 키 재사용, 성공 시에만 null 리셋 |
| `src/app/[lang]/production/mps/components/MpsContent.tsx:70` | `POST /api/v2/production/forecast-mps` | `apiFetch` 호출 (멱등키 헤더 미전송) | `v2Fetch`로 전환, `confirmIdemRef` 적용 및 실패 시 동일 `confirmedAt`·키 재사용 |
| `src/app/[lang]/production/mps/components/MpsPlanRunButton.tsx:35` | `POST /api/v2/production/forecast-mps` | `apiFetch` 호출 (멱등키 헤더 미전송) | `v2Fetch`로 전환, `runIdemRef` 적용, 실패 시 동일 키 유지 및 성공 시 초기화 |
| `src/app/[lang]/production/mrp/components/MrpContent.tsx:68` | `POST /api/v2/engines/mrp/run` | `v2Fetch` 호출 시 멱등키 미전송 | `runMrpIdemRef` 적용, `Idempotency-Key` 헤더 주입 및 성공 시 null 초기화 |
| `src/app/[lang]/production/mrp/components/MrpContent.tsx:139` | `POST /api/v2/production/mrp/generate-po` | `v2Fetch` 호출 시 멱등키 미전송 | `genPoIdemRef` 적용, `Idempotency-Key` 헤더 주입 및 성공 시 null 초기화 |
| `src/components/production/ecos/EcoDetailModal.tsx:44` | `POST /api/v2/production/eco` | `v2Fetch` 호출 시 매번 새 `approval_id` 생성 및 멱등키 미지정 | `approveIdemRef` 적용, 실패 시 동일 `approval_id` 및 `Idempotency-Key` 유지 |
| `src/components/production/ecos/EcoDetailModal.tsx:66` | `POST /api/v2/production/eco` | `v2Fetch` 호출 시 멱등키 미지정 | `applyIdemRef` 적용, 실패 시 동일 키 유지, 성공 시 null 초기화 |
| `src/components/production/ecos/EcoRequestModal.tsx:62` | `POST /api/v2/production/eco` | `v2Fetch` 호출 시 멱등키 미지정 | `impactIdemRef` 적용, 실패 시 동일 키 유지, 성공 시 null 초기화 |
| `src/components/production/ecos/EcoRequestModal.tsx:89` | `POST /api/v2/production/eco` | 매번 새 `crypto.randomUUID()`로 draft/impact id 생성 및 멱등키 미지정 | `createIdemRef` 적용, 실패 시 동일 draft/impact id 및 멱등키 유지 |
| `src/hooks/production/orders/useProductionOrderActions.ts:48` | `POST /api/v2/r/production-orders` | 매 클릭마다 `orderIdempotencyKey \|\| crypto.randomUUID()` 호출 | `createIdemRef` 적용, `Idempotency-Key` 실패 시 재시도 고정 |
| `src/hooks/production/orders/useProductionOrderActions.ts:76` | `PATCH /api/v2/r/production-orders/:id` | 멱등키 미전송 | `moveIdemRef` 적용, `Idempotency-Key` 전송 및 성공 시 초기화 |
| `src/hooks/production/orders/useProductionOrderActions.ts:104` | `POST /api/v2/production/:id/complete` | 매번 새 `crypto.randomUUID()` 생성 | `completeIdemRef` 적용, 실패 시 동일 키 재시도, 성공 시 초기화 |
| `src/hooks/production/orders/useProductionOrderActions.ts:127` | `POST /api/v2/production/materials` | 매번 새 `crypto.randomUUID()` 생성 | `returnIdemRef` 적용, 실패 시 동일 키 재시도, 성공 시 초기화 |
| `src/hooks/production/orders/useProductionOrderActions.ts:149` | `POST /api/v2/r/production-orders/:id/transition` | 매번 새 `crypto.randomUUID()` 생성 | `statusIdemRef` 적용, 실패 시 동일 키 재시도, 성공 시 초기화 |

---

## 3. 의존성 목록 (Step 2)
PLAN.md 표 2: 없음 (`- 없음`)

---

## 4. 바꾼 시험 파일별 expect 수 전후

| 시험 파일 | 전 (Before) expect 수 | 후 (After) expect 수 | 상태 |
|---|---|---|---|
| `src/lib/v2/__tests__/idem_b1.ui.test.tsx` | 0 (신규 생성) | 8 | PASS |
| `src/components/production/forecast/__tests__/forecast_mps.ui.test.tsx` | 7 | 7 | PASS |
| `src/app/[lang]/production/bom/bomPage.test.ts` | 8 | 8 | PASS |
| `src/components/production/ecos/__tests__/bom_eco.ui.test.tsx` | 8 | 8 | PASS |
| `src/components/production/ecos/ecosUi.test.ts` | 18 | 18 | PASS |
| `src/components/production/__tests__/production_orders.ui.test.tsx` | 3 | 3 | PASS |

---

## 5. 검증 결과 요약 (Verify 원문)

### 1) TypeScript 타입 체크 (`npx tsc --noEmit`)
- Exit code: 0 (타입 오류 0건)

### 2) Vitest 단위 및 UI 테스트
- `src/lib/v2/__tests__/idem_b1.ui.test.tsx`: 3 passed (3)
- `src/components/production/forecast/__tests__/forecast_mps.ui.test.tsx`: 2 passed (2)
- `src/components/production/ecos/__tests__/bom_eco.ui.test.tsx`: 4 passed (4)
- `src/components/production/__tests__/production_orders.ui.test.tsx`: 1 passed (1)
- `src/app/[lang]/production/bom/bomPage.test.ts`: 2 passed (2)
- `src/components/production/ecos/ecosUi.test.ts`: 4 passed (4)
- 전체 6개 관련 테스트 파일 16개 테스트 모두 PASS (Exit code: 0)

### 3) 가드 스크립트 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1405 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (Exit code: 0)
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found` (Exit code: 0)
- `node scripts/harness/line-guard.mjs`:
  `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (Exit code: 0)

---

## 6. 소유권(owns) 준수 확인
- 수정된 소스 파일 목록:
  1. `src/app/[lang]/production/bom/components/BomPageClient.tsx` (196줄)
  2. `src/app/[lang]/production/mps/components/MpsContent.tsx` (197줄)
  3. `src/app/[lang]/production/mps/components/MpsPlanRunButton.tsx` (77줄)
  4. `src/app/[lang]/production/mrp/components/MrpContent.tsx` (197줄)
  5. `src/components/production/ecos/EcoDetailModal.tsx` (180줄)
  6. `src/components/production/ecos/EcoRequestModal.tsx` (189줄)
  7. `src/hooks/production/orders/useProductionOrderActions.ts` (181줄)
  8. `src/lib/v2/__tests__/idem_b1.ui.test.tsx` (신규 테스트)
  9. `REPORT_PGR38-ID1.md` (본 보고서)
- 모든 파일이 `PLAN.md`의 `owns` 범위 내에 있으며, `owns` 외 파일은 전혀 수정하지 않았습니다.
- 커밋 및 push는 일체 실행하지 않았습니다.
