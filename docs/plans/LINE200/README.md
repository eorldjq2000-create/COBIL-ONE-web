# LINE200 — 200줄 래칫 0 + 스택 정리 (2026-11-03 클로드 전수 검수)

클로드가 계약서를 쓰고 안티(agy)가 실행한다. 안티 사용량이 막히면 그 묶음만 클로드가 이어서 한다.

| 순서 | 계약 | 내용 | 위험 | 상태 |
|---|---|---|---|---|
| 0 | (클로드 f687151) | 보안 패치(Next RCE 등) + 견적·결재처리·QMS 분할 + 날짜 시험 수리 | high | 완료 |
| 1 | LINE-B1 | 출하·전표·MRP·라우팅·설비PM 화면 5개 | low | 완료(클로드) |
| 2 | LINE-B2 | 대시보드·영업·가이드투어·상단바·재고탭 7개 | low | 완료 |
| 3 | LINE-B3 | MFA 복구·MFA 모달·결재 액션·회의 4개 | high | 완료 |
| 4 | LINE-B4 | QMS 검사·CAPA·회계전표 API 3개 | high | 대기 |
| 5 | LINE-B5 | 시험 파일 6개 + 200줄 기준선 0 | low | 대기 |
| 6 | LINE-B6 | 안 쓰는 패키지 정리 | medium | 대기 |

B1·B2·B5·B6 은 owns 가 겹치지 않아 동시에 돌려도 된다(locales json 4개와 baseline.json 은 겹치므로 커밋 직전 `git pull --rebase` 로 합친다). B3·B4 는 위험 high — 하나씩.

실행: 해당 파일을 `PLAN.md` 로 복사한 뒤 안티 실행. 예) `cp docs/plans/LINE200/LINE-B1.md PLAN.md`
