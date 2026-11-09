# REPORT: W4 A-S 결재 서버 합류 보정 (attempt 4)

## 1. 개요 및 범위
- **발주 결재 상신 보정 (attempt 4)**: 발주 결재 상신 시 500 에러 및 가려진 409 3건(금액·정의·결재자) 완전 보정.
- **결재 엔진 불변 준수**: `src/server/engines/approval/**` 파일 0줄 수정. 계약 및 zod 스키마 엄격 준수.
- `submitOrder(ctx: RouteContext<OrderSubmitInput>, orderId: string)` 로 시그니처 전환 및 `submitApproval({ ...ctx, input: { document_type: 'PURCHASE_ORDER', ... } })` 에서 `as any` 제거.
- 발주 헤더 금액(`supply_amount_krw`, `tax_amount_krw`, `total_amount_krw`)과 라인 합계 정합 일치.
- 결재 정의(`PURCHASE_ORDER`, `schema_version: 1`) 및 독립 결재자 멤버(기안자 자기승인 차단 방어) 픽스처 보강.
- 모든 시험 및 가드는 포그라운드로만 실행 완료. 커밋·push 없음. UTF-8 BOM 없음. 전 파일 199줄 이하 준수.

## 2. 변경 파일 및 소유권 대조 (owns)
수정된 5개 파일 모두 PLAN.md의 `owns` 목록 내에 위치합니다.
| 파일 | 줄수 | 변경 내용 |
| --- | --- | --- |
| `src/server/purchasing/order.ts` | 120 | `submitOrder` 시그니처 `ctx: RouteContext` 전환, `as any` 제거, `PURCHASE_ORDER` 전달 |
| `src/app/api/v2/purchasing/orders/[id]/submit/route.ts` | 12 | handler `(ctx) => submitOrder(ctx, ctx.params.id)` 연결 |
| `tests/pg/fixtures/w4_p_db.ts` | 143 | 결재자 멤버 생성, `PURCHASE_ORDER` 정의 및 스키마 v1 condition_snapshot 반영 |
| `tests/pg/w4_p_approval.test.ts` | 99 | 발주 헤더 금액을 라인 합계와 일치(supply 100000 / tax 10000 / total 110000) |
| `tests/pg/w4_p_http.test.ts` | 152 | 발주 헤더 금액을 라인 합계와 일치(supply 10000 / tax 1000 / total 11000) |

## 3. 지켜야 할 단언 전수 검증
- `w4_p_approval.test.ts`:
  - :42 상신 status 200 검증 통과
  - :44 approval_instance_id 존재 확인
  - :48-50 상신 직후 `processApprovedOrder` reject 확인 (상신 시 발주 확정 금지)
  - :63-70 승인 후 `ISSUED` 확정 확인
  - :97 입고 존재하는 발주 취소 시 409 차단 확인
- `w4_p_http.test.ts`:
  - :110-111 상신 status 200 및 approval_instance_id 검증 통과
  - :114-115 상신 직후 `cancelOrder` (row_version: 1) 호출 200 성공 및 `CANCELLED` 검증 통과

## 4. 검증 결과 요약
모든 검증은 포그라운드로 직접 실행하여 exit 0을 확인하였습니다.
| 명령 | exit | 결과 요약 |
| --- | --- | --- |
| `vitest tests/pg/w4_p_approval.test.ts tests/pg/w4_p_http.test.ts` | 0 | 2 passed (2), 8 passed (8) |
| `vitest tests/pg/w4_p_` (6개 파일) | 0 | 6 passed (6), 21 passed (21) |
| `vitest tests/pg/w4_a_` (2개 파일) | 0 | 2 passed (2), 18 passed (18) |
| `npx.cmd tsc --noEmit` | 0 | TypeScript 타입 에러 0건 통과 |
| `node scripts/harness/client-secret-guard.mjs` | 0 | PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | PASS: 에러 원문 노출 래칫 기준선 통과 (94/94) |
| `node scripts/harness/line-guard.mjs` | 0 | PASS: 200줄 초과 파일 0개 (기준선: 0) |

## 5. 결론 및 규격 준수
- PLAN.md 마지막 절(attempt 4)의 6개 항목 요구사항 100% 충족.
- 결재 엔진 디렉토리(`src/server/engines/approval/**`) 일체 미수정.
- 커밋 금지(`커밋하지 마라`) 규칙 준수로 git commit 및 push 일체 미수행.
- UTF-8 BOM 없음.
