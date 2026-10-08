---
intent: PUSH-P5F — 재고 이력 3가지 STK5(사장님 결정 10-09 1a2a3a: 지점 이동 이력·택배 자동입고 이력·실사<보류 자동 축소) + 실사 화면 보류분 입력 STK6 + 소형 결함 SMALL1(시리얼 개수=수량·같은 창고 SKU 중복 차단·인사 대시보드 데모 혼합 제거) 배포(사장님 밤사이 배포 승인 10-09 — 하네스 16/16 통과분). 코빌원 main af2181ac = 1e400562(배포됨) 이후 합류분. 클로드가 main 하네스 16/16 확인(401.8s).
risk: medium
owns:
  - REPORT_PUSH_P5F.md
owns_source: 클로드 확인 — git log -1 = af2181ac, 하네스 16/16 PASS(401.8s)
verify: git ls-remote origin main
attempt: 1
open:
  - none
---

# PUSH-P5F — git push 만

포그라운드로만. 파일 수정·하위 에이전트 금지.

1. `git rev-parse --short HEAD` 가 `af2181ac` 가 아니면 멈추고 REPORT.
2. 같은 셸에서 `SMOKE_BASE_URL=https://cobilone.cobil.kr` 설정 후 `git push origin main` — pre-push 하네스 끝까지 기다려라(최대 15분). coverage·test 시간 초과로만 실패하면 1회 재시도, 그 외 원문 끝 20줄 REPORT.
3. `REPORT_PUSH_P5F.md` 를 새로 써라: `git ls-remote origin main` 과 `git rev-parse HEAD`.

## 금지
`--no-verify`·강제 푸시, 파일 수정, firebase deploy, 백필 스크립트 실행, 금고 접근.
