---
intent: "CX-WL5 — 화이트라벨: 관리자 앱의 결제(포트원·토스) 상점명과 세금계산서(팝빌) 공급자 정보를 하드코딩에서 설정으로 분리(구매자별 납품 시 다른 사업자로 발행 가능하게)."
risk: high
bundle: "11-09 심야 일괄 — 클로드 사용량 소진 중 코덱스·안티 최대 가동."
owns:
  - "apps/admin/src/lib/subscriptionInvoice/**"
  - "apps/admin/src/config/**"
  - "src/services/billing/**"
  - "src/config/billing*.ts"
  - "REPORT_CX-WL5.md"
owns_source: "클로드 확인(11-09 23:30) — 통합 브랜치 b537fc12. 근거 문서 A:/lanes/_HANDOFF_20261109_2300.md, A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md, A:/lanes/_w4plan/W4_BUNDLES.md."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.
검증(전부 포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

## 할 일
1. A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md 1.11(결제·PG 상점명)·1.12(관리자 앱) 표에서 owns 안 위치 확정.
2. 실패하는 시험 먼저: 공급자 정보·상점명이 설정 하나에서 오는지, 기본값이 지금 값과 같은지, 설정이 비면 세금계산서 발행이 400 SUPPLIER_NOT_CONFIGURED 로 막히고 외부 호출 0(조용히 기본값으로 발행 금지).
3. 비밀값(API 키·인증서)은 기존 서버 환경변수 그대로 — 설정 객체에 넣지 마라. 결제 금액·멱등·검증 로직은 건드리지 마라(payment-integrity).
4. 관리자 앱 시험: npx vitest run -c apps/admin/vitest.config.mts apps/admin, npx tsc --noEmit -p apps/admin(.next/types 캐시 오류는 사유만).
