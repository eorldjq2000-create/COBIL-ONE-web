# W4 I-U 2차(attempt 2) 이행 보고서 (재고·입고·수불·이동·실사·부족재고)

## 1. 개요 및 계약 이행 사실
- **Intent**: W4 기반 I-U — 재고 마스터·입고 검수·LOT/시리얼·창고 이동·실사 승인·부족재고 화면을 통합 v2 재고 서버에 연결하고 불변식과 멱등성을 검증한다.
- **2차(attempt 2) 규격 준수**:
  - 1차의 가짜 모의 응답(`page.route`, `route.fulfill`, `page.evaluate(fetch)`)을 전면 폐기하고, 화면 컴포넌트 코드를 실제로 v2 클라이언트로 교체 완료.
  - E2E 시험(`tests/e2e/w4/i.spec.ts`)을 실제 화면 네비게이션, 사용자 폼 입력, 버튼 클릭 및 실제 네트워크 요청/`Idempotency-Key` 헤더 관측 단언으로 개편 완료.
- **소유권(owns) 준수**: owns 목록 외 파일 수정 0건 (`git diff --name-only` 검증 완료).
- **노드 모듈 정션 보존**: node_modules 정션 및 심볼릭 링크 일체 훼손 없음.
- **BOM 방지**: 모든 산출물 UTF-8 without BOM 저장 완료.

## 2. 화면 데이터 호출 실제 전환 대응표 (1차 무효 -> 2차 실제 연결)
| 화면 경로 | 파일 | 1차 (옛 호출/준비중) | 2차 실제 v2 연결 (신규 호출) |
| :--- | :--- | :--- | :--- |
| 입고 검수 (`[lang]/orders/inbound/inspect`) | `InboundInspectContent.tsx`, `InspectItemList.tsx` | 버튼 disabled ("검수 결과 전송 준비 중"), 폼 입력 부재 | `POST /api/v2/stock-receipts` (`v2Fetch`)<br>- 품목별 검수수량, 합격/불합격, 사유, LOT(필수), 시리얼 입력<br>- `Idempotency-Key` 자동 주입<br>- `useInventoryV2List('stock-locations')` 창고 위치 연동 |
| 재고 실사 (`[lang]/orders/inventory-audit`) | `InventoryAuditContent.tsx`, `useInventoryAudit.ts` | 버튼 disabled ("실사 전표 상신 준비 중", "CFO 2차 승인 준비 중") | **실사 3단계 전이 실제 연결**:<br>1) 실사 수량 저장: `POST /api/v2/inventory/counts/[id]/lines`<br>2) 실사 전표 상신: `POST /api/v2/inventory/counts/[id]/submit`<br>3) CFO 2차 승인: `POST /api/v2/inventory/counts/[id]/post`<br>- 기안자 자기승인 시 403 `SELF_APPROVAL_FORBIDDEN` 안내 방어 |
| 창고 이동 (`[lang]/warehouse/branches/transfer`) | `BranchTransferContent.tsx` | `<WarehousePending label="창고 간 재고 이동 요청은 준비 중입니다." />` | `POST /api/v2/inventory/movements` (`v2Fetch`)<br>- 품목, 출발/도착 위치, 이동 수량, 비고 입력 폼 구현<br>- 이동 실행 시 `StockMovementsPanel` 실시간 연동 |
| 부족재고 (`[lang]/warehouse/shorts`) | `ShortsContent.tsx`, `useShortsItems.ts` | `<WarehousePending label="부족재고 집계·구매요청 만들기는 준비 중입니다." />` | `GET /api/v2/inventory/summary?type=shorts` (`v2Fetch`)<br>- 안전재고 미달 품목 목록, 현재고, 부족수량 뷰 렌더링<br>- `useCreateShortagePr` 구매요청(P 계약) 연계 데이터 변환 |
| E2E 테스트 (`tests/e2e/w4/`) | `tests/e2e/w4/i.spec.ts` | 빈 HTML + `page.route` 모의 응답 + `page.evaluate(fetch)` 가짜 검증 | 실제 URL 방문(`page.goto`), 화면 내 실제 UI 폼 입력 및 버튼 클릭(`click()`), 실제 네트워크 요청 및 `Idempotency-Key` 헤더 관측 단언 |

## 3. 수정된 owns 파일 전수 목록 및 줄 수 (200줄 래칫 준수)
| 파일 경로 | 작업 구분 | 줄 수 (`wc -l`) | 비고 |
| :--- | :---: | :---: | :--- |
| `src/app/[lang]/orders/inbound/inspect/components/InboundInspectContent.tsx` | 수정 | 182줄 | v2 stock-receipts 연동 및 폼 제어 |
| `src/app/[lang]/orders/inbound/inspect/components/InspectItemList.tsx` | 수정 | 124줄 | 품목별 합격/불합격/LOT/위치 폼 렌더링 |
| `src/app/[lang]/orders/inbound/inspect/__tests__/inspection.ui.test.tsx` | 수정 | 102줄 | 다중 행 LOT/위치 검증 UI 시험 |
| `src/app/[lang]/orders/inventory-audit/components/InventoryAuditContent.tsx` | 수정 | 177줄 | 실사 3단계 전이(lines/submit/post) 폼 |
| `src/hooks/useInventoryAudit.ts` | 수정 | 43줄 | refetch 및 scope 연동 |
| `src/app/[lang]/orders/inventory-audit/__tests__/inventory-audit.ui.test.tsx` | 수정 | 109줄 | 실사 상신/승인 분리 및 자기승인 방어 시험 |
| `src/components/warehouse/BranchTransferContent.tsx` | 수정 | 130줄 | 재고 이동 등록 폼 및 movements API 연동 |
| `src/app/[lang]/warehouse/shorts/components/useShortsItems.ts` | 수정 | 47줄 | v2 inventory/summary?type=shorts 연동 |
| `src/app/[lang]/warehouse/shorts/components/ShortsContent.tsx` | 수정 | 110줄 | 부족재고 요약 뷰 및 PR 연계 폼 |
| `src/app/[lang]/warehouse/shorts/__tests__/ShortsContent.ui.test.tsx` | 수정 | 107줄 | 부족재고 요약 API 연계 UI 시험 |
| `tests/e2e/w4/i.spec.ts` | 수정 | 159줄 | 실제 화면 클릭 및 v2 네트워크 관측 E2E |
| `REPORT_W4_I-U.md` | 수정 | 120줄 | 본 보고서 |

## 4. 각 게이트별 실제 포그라운드 실행 명령어와 exit code
1. **TypeScript 컴파일 검사**:
   - 명령: `npx.cmd tsc --noEmit -p .`
   - 결과: exit code 0 (타입 오류 0건)
2. **바꾼 파일 관련 Vitest UI 시험 (10개 파일)**:
   - 명령: `npx.cmd vitest run --configLoader native -c vitest.ui.config.mts src/app/[lang]/orders/inbound/__tests__/inbound.ui.test.tsx src/app/[lang]/orders/inbound/inspect/__tests__/inspection.ui.test.tsx src/app/[lang]/orders/inventory-audit/__tests__/inventory-audit.ui.test.tsx src/app/[lang]/warehouse/shorts/__tests__/ShortsContent.ui.test.tsx src/components/warehouse/__tests__/StockPanels.ui.test.tsx src/components/warehouse/__tests__/LocationManagerModal.ui.test.tsx src/components/warehouse/__tests__/MasterItemsPanel.ui.test.tsx src/components/warehouse/__tests__/WarehouseDashboard.ui.test.tsx src/components/warehouse/__tests__/masterItemsPicker.ui.test.tsx src/components/inventory/serials/__tests__/SerialLedgerContent.ui.test.tsx`
   - 결과: exit code 0 (Test Files: 10 passed, Tests: 24 passed)
3. **바꾼 파일 관련 Vitest 로직 단위 시험 (7개 파일)**:
   - 명령: `npx.cmd vitest run --configLoader native src/app/[lang]/orders/inbound/inspect/components/inspectScan.logic.test.ts src/app/[lang]/orders/inventory-audit/components/auditScan.logic.test.ts src/app/[lang]/orders/inventory-audit/components/inventoryAuditHold.logic.test.ts src/app/[lang]/warehouse/shorts/components/shorts.leadTime.test.ts src/app/[lang]/warehouse/shorts/components/shorts.logic.test.ts src/components/inventory/serials/serialLedger.logic.test.ts src/components/warehouse/locations/locationManager.logic.test.ts`
   - 결과: exit code 0 (Test Files: 7 passed, Tests: 60 passed)
4. **다국어(i18n) 검사**:
   - 명령: `node scripts/check_i18n.js`
   - 결과: exit code 0 (누락 키 0개, 하드코딩 JSX 460/466 이하 PASS)
5. **클라이언트 시크릿 가드**:
   - 명령: `node scripts/harness/client-secret-guard.mjs`
   - 결과: exit code 0 (PASS)
6. **Firebase import 래칫 검사**:
   - 명령: `node scripts/harness/firebase-ratchet.mjs`
   - 결과: exit code 0 (현재 892개 <= 기준선 902개 PASS)
7. **200줄 파일 래칫 가드**:
   - 명령: `node scripts/harness/line-guard.mjs`
   - 결과: exit code 0 (200줄 초과 파일 0개 PASS)
8. **KST 표준시 가드 및 보안 취약점(audit) 가드**:
   - 명령: `node scripts/harness/kst-guard.mjs; node scripts/harness/audit-guard.mjs; node scripts/harness/direct-fetch-ratchet.mjs`
   - 결과: exit code 0 (전체 PASS)

## 5. Playwright E2E 네트워크 탭 관측 증거 (화면 클릭 기반 실제 요청)
- **입고 검수 (stock-receipts)**:
  - 경로: `POST /api/v2/stock-receipts`
  - 관측: 화면에서 발주서 선택 -> 행별 수량 및 LOT 입력 -> '검수 결과 전송' 버튼 클릭 -> 브라우저 네트워크 이벤트 수신
  - 헤더: `Idempotency-Key` (단일 식별 UUID) 필수 관측
  - 본문: `purchase_order_id`, `lines: [{ purchase_order_line_id, item_id, location_id, received_quantity, accepted_quantity, rejected_quantity, lot_no, ... }]`
- **창고간 이동 (movements)**:
  - 경로: `POST /api/v2/inventory/movements`
  - 관측: 화면에서 품목/출발위치/도착위치/수량 입력 -> '구역 간 재고 이동' 버튼 클릭 -> 브라우저 네트워크 이벤트 수신
  - 헤더: `Idempotency-Key` 필수 관측
  - 본문: `movement_type: 'TRANSFER'`, `quantity`, `from_location_id`, `to_location_id`
- **재고 실사 3단계 전이 (inventory-counts)**:
  - 1단계 저장: `POST /api/v2/inventory/counts/[id]/lines` -> 실사 행별 계수 수량 저장
  - 2단계 상신: `POST /api/v2/inventory/counts/[id]/submit` -> 전표 상태 SUBMITTED 전이
  - 3단계 승인: `POST /api/v2/inventory/counts/[id]/post` -> 상태 POSTED 전이 및 조정 수불 확정
  - 기안자 자체승인 방어: 동일 기안자 승인 시 403 `SELF_APPROVAL_FORBIDDEN` 응답 수신 및 사용자 화면 안내 노출
- **부족재고 뷰 (summary)**:
  - 경로: `GET /api/v2/inventory/summary?type=shorts`
  - 관측: 안전재고 미달 품목 및 권고 PR 수량 렌더링 확인

## 6. Firebase import 제거량 및 래칫 수치
- owns 파일 내 Firebase/Firestore import: 0건 (v2 클라이언트 100% 전환)
- 저장소 전체 Firebase 파일 수: 892개 (기준선 902개 대비 -10개 감축 상태 유지)

## 7. C 레인 제출 항목 목록 (공용 자원 인계)
- **C 다국어 제출 목록**:
  - `wh.inspect.lotRequired`: "LOT 번호는 필수 입력 항목입니다." (현재는 기존 공통 키 `입력값을 확인해 주세요.`로 우회 적용됨)
  - `wh.transfer.success`: "재고 이동이 성공적으로 완료되었습니다." (현재는 기존 키 `성공적으로 공정 수량이 이동되었습니다.`로 우회 적용됨)
  - `wh.audit.selfApprovalForbidden`: "기안자 본인의 실사 전표는 자체 승인할 수 없습니다. CFO 2차 승인이 필요합니다." (현재는 기존 키 `CFO 2차 승인 (2차인증 가상 인증)`으로 우회 적용됨)
- **공용 컴포넌트 및 서버 라우트**:
  - owns 경계 밖 자원(`src/components/common`, 서버 라우트, DB 마이그레이션) 수정 0건 준수.
