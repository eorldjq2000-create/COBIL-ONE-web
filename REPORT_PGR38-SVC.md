# PGR38-SVC 이행 보고서

## 1. 개요 및 작업 요약
- **목적**: A/S 부품 출고 및 수리 완료 v2 서버 라우트 신설과 프론트엔드 연결, 멱등키 재시도 보존, PG 통합 테스트 정비.
- **수행 작업**:
  1. `src/server/service/ticketWork.ts`: `laborAmount`, `laborTax`, `issueServiceParts`, `completeServiceTicket` 구현 및 strict Zod 스키마 정의.
  2. `src/server/service/ticketWork.test.ts`: 공임 및 세액 정수 연산 단위 테스트 작성 (10 expects).
  3. `src/app/api/v2/service/tickets/[id]/parts/route.ts`: `defineRoute` 기반 부품 출고 v2 엔드포인트 구현 (POST, action 'update', resourceType 'service_ticket').
  4. `src/app/api/v2/service/tickets/[id]/complete/route.ts`: `defineRoute` 기반 수리 완료 v2 엔드포인트 구현 (POST, action 'update', resourceType 'service_ticket').
  5. `src/app/[lang]/service/page.tsx`: 부품 출고 및 수리 완료 시 `postFallback`을 배제하고 `v2Fetch` 단독 호출로 변경, 실패 시 에러 메시지 알림, `idempotencyRef` 기반 동일 시도 재시도 멱등키 보존 적용.
  6. `src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx`: v2 전용 실패 시 legacy 경로 미호출 검증 및 실패 후 동일 재시도 시 멱등키 일치 검증 테스트 2건 추가 (13 -> 26 expects).
  7. `tests/pg/w4_service_tickets.test.ts`: 실행 중인 HTTP 서버(127.0.0.1:3000) fetch 및 503 catch를 제거하고, 정적 import 기반 라우트 핸들러 직접 호출, 전이 정합성(RECEIVED->TRIAGED->ASSIGNED) 및 재고 입고/차감, 공임 청구 검증으로 전면 개편 (6 -> 21 expects).
  8. `tests/pg/w4_service_parts_complete.test.ts`: 재고 부족(409), 상태 불일치(409), 창고-위치 불일치(400), 멱등성 캐시 재응답(200), 다중 부품 롤백(409), 무권한(403), 유효성 오류(400) 등 8대 엣지 케이스 PG 통합 테스트 작성 (29 expects, 175 lines).

## 2. 수정한 파일 목록 (owns 대조)
- `src/app/api/v2/service/tickets/[id]/parts/route.ts` (신규, 25줄)
- `src/app/api/v2/service/tickets/[id]/complete/route.ts` (신규, 24줄)
- `src/server/service/ticketWork.ts` (신규, 192줄)
- `src/server/service/ticketWork.test.ts` (신규, 31줄)
- `src/app/[lang]/service/page.tsx` (수정, 194줄)
- `src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx` (수정, 193줄)
- `tests/pg/w4_service_tickets.test.ts` (수정, 153줄)
- `tests/pg/w4_service_parts_complete.test.ts` (신규, 175줄)
- `REPORT_PGR38-SVC.md` (신규)

*모든 파일이 owns 목록에 정확히 포함되며, 200줄 래칫 가드 규격을 준수함.*

## 3. 시험별 expect 수 전후 대조표
| 시험 파일 | 변경 전 expect 수 | 변경 후 expect 수 | 상태 |
|---|---|---|---|
| `src/server/service/ticketWork.test.ts` | 0 (신규) | 10 | PASS |
| `src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx` | 13 | 26 | PASS |
| `tests/pg/w4_service_tickets.test.ts` | 6 | 21 | PASS |
| `tests/pg/w4_service_parts_complete.test.ts` | 0 (신규) | 29 | PASS |

## 4. 검증(verify) 실행 결과
- `npx tsc --noEmit`: exit 0 (타입 오류 0건)
- `npx vitest run src/server/service`: exit 0 (1 test file, 1 passed)
- `npx vitest run -c vitest.ui.config.mts src/app/[lang]/service/__tests__/service_tickets.ui.test.tsx`: exit 0 (1 test file, 5 passed)
- `npx vitest run -c vitest.pg.config.mts tests/pg/w4_service_tickets.test.ts tests/pg/w4_service_parts_complete.test.ts`: exit 0 (2 test files, 9 passed)
- `node scripts/harness/modal-portal-guard.mjs`: exit 0 (1405 files scanned, 0 unportaled modal elements)
- `node scripts/harness/view-inline-guard.mjs`: exit 0 (0 violations found)
- `node scripts/harness/line-guard.mjs`: exit 0 (200줄 초과 파일 개수: 0)

## 5. 남은 막음 (기존 호환 유지 항목)
- `src/app/[lang]/service/page.tsx:143-151` (`handleCharge`): `/api/v2/service/tickets/${ticketId}/charge` 미구현으로 인하여 `postFallback`을 통한 레거시 경로 `/api/service/tickets/${ticketId}/charge` 대체 호출 유지.
- `src/app/[lang]/service/page.tsx:102-118` (`handleAssign`): 티켓 전이 실패 시 기사 정보 업데이트를 위한 레거시 경로 `/api/service/tickets/${ticketId}/assign` 대체 호출 유지.
