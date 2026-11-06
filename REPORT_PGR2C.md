# REPORT_PGR2C — PostgreSQL Core 재구축 PGR2C 배치 완료 보고서

## 1. Git 로그

### 1-1. `git log --oneline -15`
```text
ba840a84 fix(api): PGR2C BigInt 리터럴 생성자 호환성 수정
f7292d0f feat(retention): PGR2C 법적보존·반출·파기 4단계 API 및 경합 직렬화 구현
e9f44005 feat(api): PGR2C v2 문서번호 표준화 및 수주금액 bigint 상한 검증 반영
44770655 feat(db): PGR2C 문서번호 발급·세금계산서 가드·출고배분 검증·보존시드 마이그레이션 반영
23894879 feat(time): PGR2C KST 날짜 변환 함수 구현
7ce9b878 test(auth): PGR2C 만료 토큰 거부 및 경계 시험 복구
d0b81d84 feat(api): 수주 금액 안전정수 범위 검증 및 BigInt 부가세 계산 반영 (Item 9)
e497ea9e fix(http): 멱등 키 사전 선점 INSERT 및 행 잠금 기반 동시성 경쟁 제어 (Item 8)
e6092673 feat(auth): 토큰 알고리즘 RS256/ES256 고정, issuer/aud/exp 필수 검증 (Item 7)
37032030 fix(db): stock_movement LOT 열 보강 및 LOT 잔액·HOLD 가용량 검증 반영 (Item 6)
fd631259 fix(db): 세금계산서 및 급여 문서 상태 강등 방어 트리거 구현 (Item 5)
26460280 fix(db): begin_impersonation 컬럼 매핑 수정 및 대리접속 검증 시험 추가 (Item 4)
6d171e84 test(pg): begin_request 비활성/정지 멤버십 및 타사 지점 거부 시험 추가 (Item 3)
64fbed04 feat(db): 함수 실행 권한 회수 및 관리 함수 권한 검사 강화 (Item 1, 2)
636e510b feat(api): defineRoute 공통 래퍼 및 v2 수주·출고·전표 API 및 E2E 시험 구현
```

### 1-2. `git log -1 --format=%s`
```text
fix(api): PGR2C BigInt 리터럴 생성자 호환성 수정
```

---

## 2. 검증 (Verify) 실행 결과

### 2-1. Verify 실행 요약 (끝 30줄)
```text
=== 1. TSC TYPECHECK ===
tsc: PASS
=== 2. VITEST PGR2C TESTS ===

 RUN  v4.1.12 C:/tmp/pgr2c

 Test Files  13 passed (13)
      Tests  39 passed (39)
   Start at  02:53:45
   Duration  16.90s (transform 262ms, setup 0ms, import 1.98s, tests 12.62s, environment 1ms)

=== 3. LINE GUARD ===
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
=== 4. ESLINT ===
eslint: PASS
=== 5. INVARIANTS & INTEGRITY GUARDS ===
expect check: PASS (0 removed assertions)
skip/only check: PASS (0 skipped/only tests)
modified/deleted tests check: PASS
all ts <= 200 lines: PASS
untouched base files (0001/0002/http): PASS
Date.now / toISOString banned check: PASS
```

---

## 3. 항목별 이행 결과

| 항목 | 요구 명세 및 계약 사항 | 구현 상태 | 관련 파일 |
|---|---|---|---|
| **1. 만료 토큰 시험 복구** | PGR1B에서 누락된 만료 토큰 거부(401) 및 경계값(exp 전후) 시험 복구 | 완료 | `tests/pg/pgr2c_auth_expired.test.ts` |
| **2. KST 날짜 변환 함수** | `Date.now()` / `toISOString()` 사용을 금지하고 `Intl.DateTimeFormat` 기반 KST YYYY-MM-DD 변환 유틸 제공 | 완료 | `src/server/time/kstDate.ts`, `tests/pg/pgr2c_kst_date.test.ts` |
| **3. DB 마이그레이션 0005** | `app.document_sequence` 연계 `app.next_document_no` 구현 (company 격리, seq lock 분기), `app.file_object`에 `data_class` 추가, 보존/법적보존/반출/파기 테이블 6종 추가 및 RLS 설정 | 완료 | `db/migrations/0005_hardening2_retention.sql`, `src/server/db/documentNo.ts`, `tests/pg/pgr2c_document_no.test.ts` |
| **4. 세금계산서 가드** | `ISSUED` $\to$ `CANCELLED` 외 임의 수정 차단 및 `CANCELLED` 확정 상태 행 불변성 보장 | 완료 | `0005_hardening2_retention.sql`, `tests/pg/pgr2c_tax_invoice.test.ts` |
| **5. 출고 배분 가드** | `stock_movement`의 LOT/시리얼 수불 배분 합계 일치 검증 (`app.stock_movement_allocation`), 잔액/가용량 검증 | 완료 | `0005_hardening2_retention.sql`, `tests/pg/pgr2c_stock_allocation.test.ts` |
| **6. 보존 기본 시드** | 12개 법정 표준 데이터 클래스 보존 정책 시드 주입 (세무/회계 60개월, 인사 36개월 등) | 완료 | `0005_hardening2_retention.sql`, `tests/pg/pgr2c_retention_defaults.test.ts` |
| **7. V2 문서번호 표준화** | 수주(`SO`), 출고(`SHP`), 재고이동(`MOV`), 입고(`RCV`), 전표(`JRN`) 번호를 `app.next_document_no` 표준 채번으로 전면 교체 | 완료 | `src/app/api/v2/sales-orders/route.ts`, `shipments/route.ts`, `stock-receipts/route.ts`, `src/server/finance/createSalesJournalEntry.ts` |
| **8. 수주금액 상한 검증** | 수주 총액 $\le$ `9223372036854775807` (BigInt/Postgres bigint 한도) 및 안전 정수 범위 검증 추가 | 완료 | `src/app/api/v2/sales-orders/route.ts`, `tests/pg/pgr2c_sales_order_limit.test.ts` |
| **9. 법적 보존 (Legal Hold) API** | 생성(POST `/api/v2/legal-holds`), 해제(POST `/api/v2/legal-holds/[id]/release`) API 및 어드바이저리 락 직렬화 | 완료 | `src/app/api/v2/legal-holds/route.ts`, `[id]/release/route.ts`, `tests/pg/pgr2c_legal_hold.test.ts` |
| **10. 데이터 반출 (Export) API** | 반출 요청(POST `/api/v2/exports`), 다운로드 및 요청 시점 JSON 생성(GET `/api/v2/exports/[id]/download`) | 완료 | `src/app/api/v2/exports/route.ts`, `[id]/download/route.ts`, `tests/pg/pgr2c_export.test.ts` |
| **11. 데이터 파기 4단계 라이프사이클** | 요청 $\to$ 승인(분리자 원칙 검증) $\to$ 실행(어드바이저리 락 + 보존기간 만료 검증 + hold 방어 + 증명서 발급) $\to$ 완료 흐름 구현 | 완료 | `src/app/api/v2/destruction-jobs/route.ts`, `[id]/approve/route.ts`, `[id]/execute/route.ts`, `tests/pg/pgr2c_destruction_*.test.ts` |

---

## 4. 파일 라인 수 및 파일 경계 검증 (`wc -l` $\le$ 200 lines)

| 대상 파일 | 라인 수 | 200줄 초과 여부 |
|---|---|---|
| `src/app/api/v2/destruction-jobs/[id]/approve/route.ts` | 53 | 정상 (200줄 이하) |
| `src/app/api/v2/destruction-jobs/[id]/execute/route.ts` | 136 | 정상 (200줄 이하) |
| `src/app/api/v2/destruction-jobs/route.ts` | 125 | 정상 (200줄 이하) |
| `src/app/api/v2/exports/[id]/download/route.ts` | 71 | 정상 (200줄 이하) |
| `src/app/api/v2/exports/route.ts` | 43 | 정상 (200줄 이하) |
| `src/app/api/v2/legal-holds/[id]/release/route.ts` | 46 | 정상 (200줄 이하) |
| `src/app/api/v2/legal-holds/route.ts` | 60 | 정상 (200줄 이하) |
| `src/app/api/v2/sales-orders/route.ts` | 167 | 정상 (200줄 이하) |
| `src/app/api/v2/shipments/route.ts` | 144 | 정상 (200줄 이하) |
| `src/app/api/v2/stock-receipts/route.ts` | 80 | 정상 (200줄 이하) |
| `src/server/db/documentNo.ts` | 25 | 정상 (200줄 이하) |
| `src/server/finance/createSalesJournalEntry.ts` | 105 | 정상 (200줄 이하) |
| `src/server/time/kstDate.ts` | 10 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_auth_expired.test.ts` | 66 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_destruction_approval.test.ts` | 163 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_destruction_flow.test.ts` | 194 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_destruction_holds.test.ts` | 177 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_destruction_policy.test.ts` | 157 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_document_no.test.ts` | 153 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_export.test.ts` | 163 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_kst_date.test.ts` | 14 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_legal_hold.test.ts` | 151 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_retention_defaults.test.ts` | 95 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_sales_order_limit.test.ts` | 160 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_stock_allocation.test.ts` | 190 | 정상 (200줄 이하) |
| `tests/pg/pgr2c_tax_invoice.test.ts` | 102 | 정상 (200줄 이하) |

---

## 5. 남는 위험 (Remaining Risks)

1. **반출 요청 시점 즉시 생성 방식의 대규모 테넌트 CPU/메모리 한도 위험**:
   - 현재 구현은 `GET /api/v2/exports/[id]/download` 호출 시점에 별도 저장소(S3/R2) 업로드 없이 트랜잭션 내에서 요청된 테이블들의 전사 데이터를 직접 읽어 JSON으로 응답합니다.
   - 대규모 회사나 데이터 양이 방대한 테넌트의 경우 HTTP 요청 타임아웃 또는 서버리스 인스턴스의 메모리/CPU 한도를 초과할 수 있습니다.
   - 향후 비동기 배치 워커(Cloud Run Job 등) 및 파일 스토리지(R2/S3) 업로드 방식의 파이프라인으로 전환하는 것을 권장합니다.

2. **파기 대상 리소스의 범위 제한 (`file_object`에 한정)**:
   - 본 PGR2C 구현에서 파기 4단계 파이프라인(요청 $\to$ 승인 $\to$ 실행 $\to$ 증명서 발급)은 `file_object` 리소스와 `data_class`를 매핑하여 `PURGED` 상태로 마킹하는 로직으로 한정되어 있습니다.
   - R2/S3 스토리지 버킷의 물리적 객체 삭제 연동과, 향후 전표/수주/로그 등 타 DB 테이블의 실제 삭제(Hard Delete/Anonymization) 확장은 R2 연결 및 세무사 법적 검토 확정 이후 배치에서 점진적으로 다루어져야 합니다.
