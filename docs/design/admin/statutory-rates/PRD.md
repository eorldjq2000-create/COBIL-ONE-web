# F7 법정 요율표 관리 — PRD
## 왜
4대보험 요율·간이세액표·최저임금이 코드에 박혀 있어 매년 개발자가 고쳐야 한다(금고 검수 10-22: "2026-07-01 이후 한 줄, 간이세액표 2024-02-29판 한 벌"). 클로드 확인: `src/lib/payroll/statutoryRates.ts`, `src/lib/payroll/incomeTaxTable.2024-02-29.json`, `src/lib/hr/insurance/employerRates2026.ts`, `src/lib/insuranceCalculator.ts`, `src/lib/hr/yearEnd/taxTable2026.ts` 등 여러 곳.
## 범위
요율·표를 **적용 시작일이 있는 버전 문서**로 관리자 앱에서 등록·검증·발행, 고객앱은 급여 계산 시 그 날짜에 맞는 버전을 쓴다. 문서가 없으면 코드에 번들된 기본값.
## 범위 밖
세법 해석(입력은 사람이 공식 고시를 보고), 지방세 별도 표.
## 성공 기준
같은 입력이면 지금과 1원도 다르지 않음(회귀 시험), 새 버전 발행 전 검증(범위·합계) 통과 필수, 발행 이력 불변.
