# REPORT: W4 A-S 결재 서버 합류 보정 (attempt 3)

## 1. 개요 및 범위
- **W4 합류 보정 완결**: P-S 구매(`PURCHASE_ORDER`/`PO`) 및 I-S 재고(`STOCKTAKE`/`inventory_count`) 승인 연계 완료.
- `completion.ts:19-26` 무조건 503 가드를 해제하고, `processApprovedOrder` 및 `postCountAdjustment`를 동일 트랜잭션 내 `ctx.client`로 호출하도록 연결.
- 상신 → 최종 승인 → 원 업무 확정(PO `ISSUED`, 재고실사 `POSTED`), 유효성 실패 시 롤백, 동시 승인 차단 검증.
- 깨진 기존 시험 10개 파일 전부 실제 원문 및 역할 픽스처로 전환하여 100% 정상 통과 달성.
- 모든 시험 및 가드는 포그라운드로만 실행 완료. 커밋·push 없음. UTF-8 BOM 없음. 전 파일 199줄 이하 준수.

## 2. 변경 파일 및 소유권 대조 (owns)
수정된 17개 파일 모두 PLAN.md의 `owns` 목록 내에 위치합니다.
| 파일 | 줄수 | 변경 내용 |
| --- | --- | --- |
| `src/server/engines/approval/completion.ts` | 69 | 무조건 503 해제, PO/STOCKTAKE 확정 함수(`processApprovedOrder`, `postCountAdjustment`) 연결 |
| `src/server/engines/approval/decision.ts` | 137 | 최종 승인 완료 처리 순서 조정(인스턴스 상태 선반영 후 completeApproval 호출) |
| `src/server/engines/approval/documentAccess.ts` | 171 | `STOCKTAKE`/`inventory_count` lockSource 쿼리 및 라인/금액/상태 검증 추가 |
| `src/server/engines/approval/submit.ts` | 65 | 권한 체크 대상 리소스 타입 동적 분기(`purchase_order` / `inventory_count`) |
| `src/server/engines/approval/act.ts` | 63 | 회수 시 권한 체크 대상 리소스 타입 동적 분기 |
| `src/server/purchasing/approval.ts` | 85 | `document_type` 검증 시 `'PO'` 및 `'PURCHASE_ORDER'` 모두 허용 |
| `src/server/resources/domains/hr_approval_appr.ts` | 159 | 결재 4개 리소스의 오지정 `readOnly: true` 및 미등록 hiddenColumns 제거 |
| `tests/pg/pgr7_approval_all.test.ts` | 135 | 실제 PO 픽스처, 동적 역할 등급 부여 및 version 연동 전환 |
| `tests/pg/pgr7_approval_edge.test.ts` | 149 | 실제 PO 픽스처, 결재선 비활성화 및 보안 권한 연동 전환 |
| `tests/pg/pgr7_approval_flow.test.ts` | 197 | ANY, QUORUM, 병렬 그룹, 대결(위임) 실제 PO 및 역할 등급 연동 전환 |
| `tests/pg/pgr7_approval_generic.test.ts` | 78 | 실제 PO 픽스처 기반 범용 PATCH/transition 400 차단 및 DB 불변 검증 |
| `tests/pg/pgr7_approval_parity.test.ts` | 182 | 실제 PO 픽스처 기반 단일/2인 ALL/ANY parity 및 row_version 연동 전환 |
| `tests/pg/pgr7_approval_submit.test.ts` | 117 | 실제 PO 픽스처 기반 0원 상신, 금액 검증, 타사 멤버 403 차단 및 롤백 검증 |
| `tests/pg/pgr7_approval_withdraw.test.ts` | 111 | 실제 PO 픽스처 기반 승인 전 회수 및 승인 후 회수 차단(409), 멱등성 검증 |
| `tests/pg/w4_a_atomicity.test.ts` | 135 | PO 자동 확정(`ISSUED`), 공급업체 비활성 시 롤백, 동시 최종 승인 경쟁 검증 |
| `tests/pg/w4_a_http.test.ts` | 87 | P-S 연결에 따른 200 성공 상신 및 미연결 소스 503 검증 갱신 |
| `tests/pg/w4_a_scope.test.ts` | 124 | 범용 수정 400 에러 및 전이 400 에러 기대값 복구 (`PLAN.md:88` 계약 근거 인용) |

## 3. 남은 막음 표 (Remaining 503 Guards)
통합 브랜치에 아직 미도입된 타 도메인 묶음 또는 마이그레이션 대기 항목:
| 코드 파일:줄 | 에러 코드 | 기다리는 묶음 / 인계 사항 |
| --- | --- | --- |
| `src/server/engines/approval/act.ts:14` | `APPROVAL_COMMENT_INTEGRATION_REQUIRED` | 감사로그 comment 마스킹 및 `register_audit_redaction_column` 반영 (C 묶음) |
| `src/server/engines/approval/completion.ts:28, 68` | `APPROVAL_SOURCE_UNSUPPORTED` | S-S (영업수주 SALES_ORDER) 등 타 도메인 업무 확정 함수 입고 대기 |
| `src/server/engines/approval/documentAccess.ts:112` | `APPROVAL_SOURCE_UNSUPPORTED` | 계약(CONTRACT), 휴가(LEAVE) 등 추가 업무 원문 락 및 검증 연계 대기 |
| `src/server/engines/approval/form.ts:22` | `APPROVAL_SIGNATURE_INTEGRATION_REQUIRED` | 전자서명 증거의 원문 버전 연계 묶음 대기 |
| `src/server/engines/approval/snapshot.ts:37` | `APPROVAL_SIGNATURE_INTEGRATION_REQUIRED` | 전자서명 증거 스냅샷 연계 묶음 대기 |

## 4. 검증 결과 (Verification Evidence)
모든 검증은 포그라운드로 직접 실행하여 exit 0을 확인하였습니다.
| 명령 | exit | 결과 요약 |
| --- | --- | --- |
| `npx.cmd tsc --noEmit` | 0 | 타입 오류 0건 통과 |
| `vitest pgr7_approval_` (7개 파일) | 0 | 7 passed, 19 passed, 0 failed (14.87s) |
| `vitest` (기타 변경 PG 6개 파일) | 0 | 6 passed, 42 passed, 0 failed (52.57s) |
| `node scripts/harness/client-secret-guard.mjs` | 0 | PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | PASS: 에러 원문 노출 래칫 기준선 통과 (94/94) |
| `node scripts/harness/line-guard.mjs` | 0 | PASS: 200줄 초과 파일 0개 (기준선: 0) |

### 상세 테스트 실행 내역
1. `tests/pg/pgr7_approval_*.test.ts`:
   - `pgr7_approval_all.test.ts`: 1 passed
   - `pgr7_approval_edge.test.ts`: 2 passed
   - `pgr7_approval_flow.test.ts`: 4 passed
   - `pgr7_approval_generic.test.ts`: 1 passed
   - `pgr7_approval_parity.test.ts`: 3 passed
   - `pgr7_approval_submit.test.ts`: 6 passed
   - `pgr7_approval_withdraw.test.ts`: 2 passed
   - **소계: 7 test files, 19 tests passed**
2. 타 변경 PG 테스트:
   - `pgr3_7_registry.test.ts`: 8 passed
   - `pgr3_7_approval_flow.test.ts`: 4 passed
   - `sensitive_columns_registry.test.ts`: 3 passed
   - `w4_a_scope.test.ts`: 9 passed
   - `w4_a_http.test.ts`: 10 passed
   - `w4_a_atomicity.test.ts`: 9 passed
   - **소계: 6 test files, 42 tests passed**
3. **합계: 13 test files, 61 tests passed (100% PASS)**

## 5. 결론 및 준수 확인
- W4 합류 보정(attempt 3) 명시 항목 전체 완결.
- 커밋 금지(`커밋하지 마라`) 규칙 준수로 git commit 및 push 일체 미수행.
- UTF-8 BOM 전수 0건 확인.
- MFA 시크릿 복호화 없음, 비밀값 노출 없음.
