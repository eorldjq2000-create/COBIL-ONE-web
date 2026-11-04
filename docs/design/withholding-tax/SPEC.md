# 원천세 — SPEC
## 1. 집계 (순수 `src/lib/hr/withholding/*`)
입력: 지급일 기준 해당 월 `Payrolls`(확정분만), 사업소득(3.3%)·기타소득 지급 기록(어디 저장되는지 조사 — 없으면 근로만 이번 범위, 나머지 open), 퇴직 `hr/severance`.
출력: 신고서 코드별 행 `{code:'A01'(간이세액)|'A02'(중도퇴사)|'A04'(일용)|'A20'(퇴직)|'A25'(사업)|'A40'(기타)…, people, total_paid, income_tax, local_tax}` — 코드 표는 국세청 서식 최신판 기준(서식 판·시행일 상수, F7 법정 요율과 같은 버전 관리 대상).
## 2. 데이터·API
`Companies/{cc}/WithholdingReports/{YYYYMM}` 스냅샷(확정 후 불변, 재계산은 새 버전 + 차이). GET `/api/hr/withholding/{YYYYMM}`, POST `…/finalize`, GET `…/export?format=xlsx|csv`(기존 `exceljs`).
## 3. 시험
월 경계(지급일 KST), 코드별 합계, 중도퇴사·일용 분류, 확정 불변·재계산 차이, 지점 직원 포함 규칙(회사 단위 신고).

## 공통
상태 변경은 `/api/*` + firebase-admin 트랜잭션·zod·`verifyUser`·모듈 게이트·권한·지점 스코프·감사로그·KST, 화면 `t()`(ko.json 만), 파일 ≤199줄, 금액 `원`.
