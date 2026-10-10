# REPORT: L4-ctx — LOT 가드 컨텍스트 열린 V2 한정

## 1. 1단계 소비자 전수 확인 목록 (코드 수정 전)
`readLotGuardCtxInTx` 및 `readLotOutCtx` 가 반환하는 `lots` 소비처 전수 조사 결과:

| 파일 및 라인 | 용도 및 확인 내용 | 판정 |
|---|---|---|
| `src/lib/inventory/lots/lotGuard.ts:71` | `for (const l of input.lotCtx.lots) if (l.lot_scheme === 'V2') sigma += (l.lot_remaining_qty ?? 0);` — V2 만 sigma 집계 | V2 한정 (닫힌/옛 LOT 미사용) |
| `src/lib/inventory/lots/lotGuard.ts:109-110` | `if (!doc || doc.lot_scheme !== 'V2') throw new LotGuardError('LOT_INVALID', 409);` — V2 검증 | V2 한정 |
| `src/lib/inventory/lots/lotGuard.ts:132-133` | `if (lot.lot_scheme !== 'V2') continue;` — V2 자동 차감 후보 선별 | V2 한정 |
| `src/lib/inventory/lots/lotInbound.ts:52` | `for (const l of lotCtx.lots) if (l.lot_scheme === 'V2') sigma += (l.lot_remaining_qty ?? 0);` | V2 한정 |
| `src/lib/inventory/lots/lotMismatch.ts:48-50` | `if (l.lot_scheme === 'V2') { sigma += (l.lot_remaining_qty ?? 0); }` | V2 한정 |
| `src/lib/inventory/lots/planLotOut.ts:51` | `if (l && l.lot_scheme === 'V2') sigma += (l.lot_remaining_qty ?? 0);` | V2 한정 |
| `src/lib/inventory/lots/planLotOut.ts:71` | `if (!doc || doc.lot_scheme !== 'V2') return fail(2, 'LOT_INVALID');` | V2 한정 |
| `src/lib/inventory/lots/planLotOut.ts:134` | `if (!doc || doc.lot_scheme !== 'V2') continue;` | V2 한정 |
| `src/lib/inventory/lots/applyLotOnly.ts:46` | `for (const l of effectiveLots) if (l.lot_scheme === 'V2' && l.is_open !== false) sigma += ...` | 열린 V2 한정 |
| `src/lib/inventory/lots/applyLotOnly.ts:83,97,105,128,142` | `doc.lot_scheme !== 'V2'` 에러 또는 `continue` | V2 한정 |
| `src/lib/inventory/applyStockChange.ts:128,132` | 버퍼 매핑 후 `resolveLotWrite`로 전달 | 전달 래퍼 |
| `src/lib/inventory/lots/wireLotOut.ts:43` | `readLotGuardCtxInTx` 호출 후 반환 | 전달 래퍼 |
| API 및 서비스 호출처 8곳 (`stock-adjust`, `transactions`, `aggregateMaterials`, `barcode`, `branch-transfer`, `itemUpdate`, `inventory-audits`, `quality`) | `readLotOutCtx` 반환값을 `applyStockChangeInTx`로 전달 | 전달 래퍼 |

=> **확인 결과**: `lot_scheme !== 'V2'`(옛 LOT)나 `is_open === false`(닫힌 LOT)를 유효하게 소비하는 코드는 전무(0건).

---

## 2. 수정한 파일 목록 (`owns` 대조)

| 파일 | owns 포함 여부 | 변경 내용 |
|---|---|---|
| `src/lib/inventory/lots/lotGuardCtx.ts` | O (owns) | Firestore 쿼리에 `.where('lot_scheme', '==', 'V2').where('is_open', '==', true)` 추가 및 주석 갱신 |
| `src/lib/inventory/lots/lotGuardCtx.test.ts` | O (owns) | 새 단위 테스트 4개 시나리오 작성 |
| `src/lib/inventory/lots/lotInbound.test.ts` | O (owns) | 목 `where` 체인 깊이 유연화 (라인 33~40) |
| `src/lib/inventory/lots/lotMismatch.test.ts` | O (owns) | 목 `where` 체인 깊이 유연화 (라인 50~65) |
| `src/lib/inventory/lots/lotInbound.kind.test.ts` | O (owns) | Attempt 2: 목 `where` 체인 깊이 유연화 (라인 30~37) |
| `REPORT_L4-ctx.md` | O (owns) | 본 보고서 파일 작성 및 Attempt 2 결과 기록 |

- owns 밖 파일 수정: **0건** (계약 준수)
- 기존 테스트 `expect` 라인 삭제/수정: **0건** (`git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\('` = 0)

---

## 3. 바꾼 기존 시험 목 줄

1. `src/lib/inventory/lots/lotInbound.test.ts`:
```ts
<<<<
          collection: vi.fn(() => ({
            doc: vi.fn((docId?: string) => ({ id: docId || 'AUTO_ID' })),
            where: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ id: 'Q' })) })) })),
          })),
====
          collection: vi.fn(() => {
            const query: any = {
              doc: vi.fn((docId?: string) => ({ id: docId || 'AUTO_ID' })),
              limit: vi.fn(() => ({ id: 'Q' })),
            };
            query.where = vi.fn().mockReturnValue(query);
            return query;
          }),
>>>>
```

2. `src/lib/inventory/lots/lotMismatch.test.ts`:
```ts
<<<<
            where: () => ({
              where: () => ({
                limit: () => ({ path: `Companies/${docId}/${subCol}` }),
              }),
            }),
====
            query.where = () => query;
            return query;
>>>>
```

3. `src/lib/inventory/lots/lotInbound.kind.test.ts` (Attempt 2):
```ts
<<<<
          collection: vi.fn(() => ({
            doc: vi.fn((docId?: string) => ({ id: docId || 'AUTO_ID' })),
            where: vi.fn(() => ({ where: vi.fn(() => ({ limit: vi.fn(() => ({ id: 'Q' })) })) })),
          })),
====
          collection: vi.fn(() => {
            const query: any = {
              doc: vi.fn((docId?: string) => ({ id: docId || 'AUTO_ID' })),
              limit: vi.fn(() => ({ id: 'Q' })),
            };
            query.where = vi.fn().mockReturnValue(query);
            return query;
          }),
>>>>
```

---

## 4. 작업 중 발견했으나 고치지 않은 것 (범위 밖이라 미수정)

- **없음**: Attempt 1에서 발견되었던 `src/lib/inventory/lots/lotInbound.kind.test.ts`가 Attempt 2의 PLAN.md `owns`에 정식 추가되어 안전하게 수정 완료됨.

---

## 5. Attempt 2 진행 및 최종 검증 결과

- Attempt 1에서 보류되었던 `src/lib/inventory/lots/lotInbound.kind.test.ts`가 `owns`에 추가됨.
- `src/lib/inventory/lots/lotInbound.kind.test.ts`의 `makeMockDb()` 내 `where` 목을 체인 깊이 유연화 형태로 수정 (단언 및 픽스처 불변 유지).
- `verify` 전체 파이프라인 재실행 결과 **ALL VERIFY GATES PASSED (exit code 0)**.

### 개별 게이트 결과
1. `npx tsc --noEmit -p .`: **exit 0 (PASS)**
2. `npx eslint --max-warnings 0 src/lib/inventory/lots/lotGuardCtx.ts src/lib/inventory/lots/lotGuardCtx.test.ts`: **exit 0 (PASS)**
3. `node scripts/harness/line-guard.mjs`: **exit 0 (PASS, 28/28)**
4. `test "$(git diff -U0 HEAD -- '*.test.ts' | grep -cE '^-.*expect\(')" = 0`: **exit 0 (PASS, expect 삭제/수정 0건)**
5. `npx vitest run ...`: **exit 0 (PASS, 233 files passed, 1330 tests passed)**

### vitest 끝 10줄
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-l4-ctx


 Test Files  233 passed (233)
      Tests  1330 passed (1330)
   Start at  09:23:59
   Duration  23.30s (transform 12.13s, setup 0ms, import 212.70s, tests 14.76s, environment 42ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
ALL VERIFY GATES PASSED
```

---

## 6. 최종 처리
- 전체 11개 관련 게이트 및 verify 검증을 완벽히 통과하여 PLAN.md 계약에 명시된 커밋 명령을 실행함:
  `git -c core.hooksPath=/dev/null commit -m "fix(lot): L4-ctx LOT 가드 컨텍스트 조회를 열린 V2 로 한정(lot_scheme·is_open 등호 추가) — 닫힌·옛 LOT 이 limit 201 을 채워 품목 출고·대사가 영구 409 되던 결함, L2 배포 전 필수" -- src/lib/inventory/lots/lotGuardCtx.ts src/lib/inventory/lots/lotGuardCtx.test.ts src/lib/inventory/lots/lotInbound.test.ts src/lib/inventory/lots/lotMismatch.test.ts src/lib/inventory/lots/lotInbound.kind.test.ts REPORT_L4-ctx.md`
- PLAN.md 계약 지침에 따라 remote push는 수행하지 않음 (push 준비 완료).
