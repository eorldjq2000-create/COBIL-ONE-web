# 연말 결산 마감 — SPEC
## 1. 데이터
- `Companies/{cc}/FiscalYears/{YYYY}`: `{status:'OPEN'|'CLOSING'|'CLOSED', checklist:{...결과}, closing_entry_ids:string[], carryforward_entry_id, closed_at, closed_by, reopen_history:[{at,by,reason}]}`.
- 기존 `AccountingLocks` 12개월을 `locked:true` 로(기존 형식 유지), 연도 플래그는 `FiscalYears`.
- 회계연도 시작월: 회사 설정에 있으면 사용, 없으면 1월(확인 필요 — open).
## 2. 계산 (순수 함수 `src/lib/finance/yearClose/*.ts`)
- `trialBalance(entries, year)` → 계정별 잔액(기존 `generalLedger` 재사용).
- `closingEntries(tb)`: 수익(4xx)·비용(5xx~9xx, 계정과목표 `ACCOUNT_CHART` 의 category 로 판정 — 번호 범위 하드코딩 금지) 잔액을 0으로 만드는 전표 + 차액을 375(이월이익잉여금)로. 당기순손실이면 반대 방향.
- `carryforward(tb)`: 자산·부채·자본 잔액 → 다음 연도 1/1 기초잔액 전표(기존 `opening-balance` 형식 재사용 — 단 SEC12 #11 "차대 불일치 자동 흡수 금지" 를 따름: 불일치면 거부).
## 3. API (`/api/finance/year-close/{year}`)
| 메서드 | 경로 | 동작 | 오류 |
|---|---|---|---|
| GET | `/checklist` | 점검표 계산(쓰기 없음) | — |
| POST | `/start` | 상태 CLOSING, 점검 통과 필수 | 409 `CHECKLIST_FAILED` |
| POST | `/close` | **한 트랜잭션**: 손익 대체 전표·이월 전표 생성 → 12개월 잠금 → CLOSED (멱등키 필수) | 409 `ALREADY_CLOSED`, 409 `UNBALANCED` |
| POST | `/reopen` | 사유 필수, master 만, 대체·이월 전표 역분개 → OPEN, 잠금 해제는 12월만(나머지는 사용자가 월별 해제) | 403 |
전표 수가 트랜잭션 한도(500 쓰기)를 넘으면: 계정별 집계 1전표(라인 다수)로 만들어 쓰기 수를 상수로 유지.
## 4. 권한·감사
`canWriteFinance` + master/admin 만 close/reopen, 모든 단계 감사로그, 지점 사용자는 조회만(결산은 회사 단위).
## 5. 시험
순이익/순손실 방향, 손익계정 0, 1/1 재무상태표 = 12/31, 재오픈 역분개, 멱등 재요청, 미승인 전표 있으면 시작 거부, 차대 불일치 거부, KST 연말 경계.

## 공통
상태 변경은 `/api/*` + firebase-admin 트랜잭션, `verifyUser` + 모듈 구독 게이트 + 권한(`canWriteFinance` 등 기존 키), 지점 스코프, 감사 `auditLogger`, KST, `apiError`, 화면 문구 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
