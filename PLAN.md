---
intent: "CX-WL2 — 화이트라벨: 사업자 정보·약관·개인정보처리방침·DPA 의 판매자 정보를 브랜드 설정으로 바꿀 수 있게(구매자 이름으로 납품), 법령 근거 확인."
risk: high
bundle: "11-09 심야 일괄 — 클로드 사용량 소진 중 코덱스·안티 최대 가동."
owns:
  - "src/lib/legal/**"
  - "src/components/PolicyModal.tsx"
  - "src/components/legal/**"
  - "src/config/legal*.ts"
  - "src/lib/legal/__tests__/**"
  - "REPORT_CX-WL2.md"
owns_source: "클로드 확인(11-09 23:30) — 통합 브랜치 b537fc12. 근거 문서 A:/lanes/_HANDOFF_20261109_2300.md, A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md, A:/lanes/_w4plan/W4_BUNDLES.md."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 기능을 지우거나 항상 503 으로 바꾸거나 단언을 지우거나 느슨하게 하거나 시험 제한 시간을 늘려 통과시키는 것 금지(사장님 규칙). 못 고치면 파일:줄과 이유를 REPORT 에 적고 멈춘다.
검증(전부 포그라운드, Postgres 127.0.0.1:5432 확인 후): npx tsc --noEmit, npx vitest run, npx vitest run -c vitest.ui.config.mts, npx vitest run -c vitest.pg.config.mts. 요약 줄 원문을 REPORT 최종 검증 절에.

## 할 일
1. A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md 의 1.2(회사명·사업자 정보)·1.7(약관·개인정보처리방침) 표를 읽고 owns 안의 하드코딩 위치를 확정한다.
2. 실패하는 시험 먼저: 판매자 정보(상호·대표자·사업자등록번호·통신판매업 신고번호·주소·연락처·개인정보 보호책임자)를 설정 객체 하나에서 읽는지, 기본값이 지금 화면 문구와 같은지(바뀐 문자열 0), 값이 빠지면 화면이 "미설정"을 드러내는지(조용히 빈칸 금지).
3. src/config/legal.ts(신설) 에 서버·클라이언트 공용 판매자 설정(공개 값만, 환경변수 NEXT_PUBLIC_SELLER_* → 기본값). 약관·방침 본문의 판매자 자리는 이 설정으로.
4. 법령 근거: korean-law MCP 로 전자상거래 등에서의 소비자보호에 관한 법률 제10조(사업자의 신원 등 표시), 개인정보 보호법 제30조(개인정보 처리방침의 수립 및 공개)·제31조(개인정보 보호책임자의 지정) 현행 조문을 조회해 표시 항목이 빠짐없는지 대조표를 REPORT 에(조회 실패 시 "법령 미조회").
