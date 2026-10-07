# REPORT: BR-D1 재무 라우트 지점 격리(branch_uid) 서버 기록

## 1. 파일별 생성 지점 표

| 파일 | 줄 번호 | 격리 컬렉션 | 분기 기준 (actor / source / common) | 세부 설명 |
| :--- | :--- | :--- | :--- | :--- |
| `src/app/api/finance/aging/journal/route.ts` | 141 | `JournalEntries` | `actor` | 대손충당금 자동 전표 생성 시 작성자 지점(`authResult.userData`) 적용 |
| `src/app/api/finance/bank/transactions/journalOps.ts` | 79, 82 | `JournalEntries`, `clientReceivables` | `source` (fallback: `actor`) | 은행 거래 문서(`txSnap.data()`)의 `branch_uid` 우선, 부재 시 작성자 지점 적용 |
| `src/app/api/finance/bank/transactions/matchOps.ts` | 96, 104 | `JournalEntries`, `clientReceivables` | `source` | 원 전표(`j`) 및 원 수금 원장 문서의 `branch_uid` 승계 |
| `src/app/api/finance/fallback/services/vatProcessor.ts` | 85 | `JournalEntries` | `actor` | 세금계산서 엑셀 파싱 전표 생성 시 작성자 지점(`resolveActorBranchUid`) 적용 |
| `src/app/api/finance/fallback/services/storageAndAudit.ts` | 54, 91 | `AuditTrailLogs` | `actor` | 감사 로그 적재 시 실행자 지점(`resolveActorBranchUid`) 적용 |
| `src/app/api/finance/journal/ocr-submit/route.ts` | 176 | `JournalEntries` | `actor` | 영수증 OCR 분개 전표 생성 시 작성자 지점(`authResult.userData`) 적용 |
| `src/app/api/finance/journal/reverse/route.ts` | 112 | `JournalEntries` | `source` (fallback: `actor`) | 원 전표(`origData`)의 `branch_uid` 우선, 부재 시 작성자 지점(`userData`) 적용 |
| `src/app/api/finance/journal-entries/route.ts` | 156, 180 | `JournalEntries` | `actor` | 분개 전표 단건 및 일괄 생성 시 작성자 지점(`userData`) 적용 |
| `src/app/api/finance/opening-balance/route.ts` | 119 | `JournalEntries` | `actor` | 기초잔액 전표 생성 시 작성자 지점(`userData`) 적용 |
| `src/app/api/finance/route.ts` | 107 | `JournalEntries` | `actor` | 감가상각 자동 전표 생성 시 작성자 지점(`auth.userData`) 적용 |
| `src/app/api/finance/tax/route.ts` | 116 | `JournalEntries` | `source` (fallback: `actor`) | 세금계산서(`invoiceData`) 지점 우선, 부재 시 작성자 지점(`userData`) 적용 |
| `src/app/api/hr/severance/provision/route.ts` | 158 | `JournalEntries` | `actor` | 기말 퇴직급여충당부채 전표 생성 시 작성자 지점(`userData`) 적용 |

---

## 2. 줄 수 전후 비교 (200줄 래칫 준수)

| 원본 파일 | 변경 전 줄 수 | 변경 후 줄 수 | 신규 parts 파일 및 줄 수 |
| :--- | :--- | :--- | :--- |
| `src/app/api/finance/aging/journal/route.ts` | 197 | 187 | `route.parts.ts` (19줄) |
| `src/app/api/finance/bank/transactions/journalOps.ts` | 85 | 93 | - |
| `src/app/api/finance/bank/transactions/matchOps.ts` | 108 | 111 | - |
| `src/app/api/finance/fallback/services/vatProcessor.ts` | 198 | 195 | `vatProcessor.parts.ts` (10줄) |
| `src/app/api/finance/fallback/services/storageAndAudit.ts` | 97 | 110 | - |
| `src/app/api/finance/journal/ocr-submit/route.ts` | 196 | 185 | `route.parts.ts` (29줄) |
| `src/app/api/finance/journal/reverse/route.ts` | 181 | 184 | - |
| `src/app/api/finance/journal-entries/route.ts` | 238 | 243 | - (기존 대형 파일) |
| `src/app/api/finance/opening-balance/route.ts` | 193 | 166 | `route.parts.ts` (32줄) |
| `src/app/api/finance/route.ts` | 190 | 169 | `route.parts.ts` (32줄) |
| `src/app/api/finance/tax/route.ts` | 153 | 156 | - |
| `src/app/api/hr/severance/provision/route.ts` | 191 | 187 | `route.parts.ts` (8줄) |

- **Line Guard 실측 결과**: 200줄 초과 파일 수 28개 (기준선 28개 유지, PASS)

---

## 3. 신규 단위 테스트 목록 (`*.branch.test.ts`)

1. `src/app/api/finance/aging/journal/route.branch.test.ts` (4개 테스트)
2. `src/app/api/finance/bank/transactions/journalOps.branch.test.ts` (5개 테스트)
3. `src/app/api/finance/bank/transactions/matchOps.branch.test.ts` (3개 테스트)
4. `src/app/api/finance/fallback/services/vatProcessor.branch.test.ts` (4개 테스트)
5. `src/app/api/finance/fallback/services/storageAndAudit.branch.test.ts` (3개 테스트)
6. `src/app/api/finance/journal/ocr-submit/route.branch.test.ts` (4개 테스트)
7. `src/app/api/finance/journal/reverse/route.branch.test.ts` (4개 테스트)
8. `src/app/api/finance/journal-entries/route.branch.test.ts` (4개 테스트)
9. `src/app/api/finance/opening-balance/route.branch.test.ts` (4개 테스트)
10. `src/app/api/finance/route.branch.test.ts` (4개 테스트)
11. `src/app/api/finance/tax/route.branch.test.ts` (4개 테스트)
12. `src/app/api/hr/severance/provision/route.branch.test.ts` (4개 테스트)

총 47개 branch 격리 시나리오 테스트가 추가되었으며 기존 457개 테스트 포함 504개 테스트 전체 PASS.

---

## 4. verify 실행 결과 (마지막 10줄)

```text
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-brd1

 Test Files  80 passed (80)
      Tests  504 passed (504)
   Start at  06:08:29
   Duration  31.30s (transform 10.11s, setup 0ms, import 380.82s, tests 4.51s, environment 13ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
