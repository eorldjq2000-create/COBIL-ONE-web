# F7 법정 요율표 관리 — SPEC
## 1. 먼저 할 일(조사)
코드의 모든 요율·표 상수를 목록화(파일·상수명·값·적용 시작일·쓰는 함수). `insuranceCalculator.ts` 와 `payroll/insurancePremiums.ts` 처럼 **같은 요율이 두 곳**에 있으면 하나로 모으는 것을 먼저(동작 동일 시험).
## 2. 데이터
`StatutoryRates/{kind}/versions/{effective_from}`: kind ∈ `nps`(국민연금 요율·기준소득 상하한), `nhis`(건강보험·장기요양 비율), `ei`(고용보험 근로자·사업주 규모별), `ica`(산재 — 업종별이라 회사 설정 유지면 제외), `min_wage`, `income_tax_table`(간이세액표 — 큰 표는 Storage JSON + 해시), `year_end`. 필드 `{effective_from, payload, source_url, published_by, published_at, sha256}` — 발행 후 수정 불가(새 버전으로만).
## 3. 고객앱 읽기
`getStatutoryRates(kind, date)`: 메모리 캐시(10분) → 해당 날짜 이하 최신 버전 → 없거나 읽기 실패면 **번들 기본값**(현재 코드 값) + 경고 로그. 급여 계산 함수가 날짜를 받아 이걸 쓰게.
## 4. 관리자
화면 `/statutory-rates`: kind 별 버전 목록, 새 버전 초안 → 검증(요율 0~0.2, 상한>하한, 간이세액표 행 단조 증가 등) → 미리보기(샘플 급여 5건 계산 비교: 현행 vs 새 버전) → 발행.
## 5. 시험
회귀: 현행 번들값으로 계산한 기존 급여 시험 전부 동일, 날짜별 버전 선택(경계 하루 전/당일), 읽기 실패 시 번들값, 검증 실패 시 발행 불가.

## 공통
- 경로는 MERGE-ADMIN 이후 `apps/admin/src/...`. 인증 `verifyAdmin` + MFA 세션. 쓰기 API 는 zod·`AdminLogs` 감사(비밀 마지막 4자리)·레이트리밋·공통 오류 응답.
- 관리자 앱 i18n 없음. 고객앱에 화면이 생기면 `t()` + ko.json 만(D3). 파일 ≤199줄.
