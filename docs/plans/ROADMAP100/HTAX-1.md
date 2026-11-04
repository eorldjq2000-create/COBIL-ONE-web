---
intent: HTAX-1 — 팝빌 홈택스 수집·카드 매입 집계 서버
risk: high
owns:
  - "src/lib/finance/taxInvoice/hometax*"
  - "src/lib/finance/vat/**"
  - "src/app/api/finance/vat/**"
  - "src/services/finance/vat/**"
  - src/locales/ko.json
  - REPORT_HTAX-1.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/lib/finance/vat src/lib/finance/taxInvoice src/app/api/finance/vat src/services/finance/vat && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/lib/finance src/app/api/finance/vat
attempt: 1
prior_failure:
  - "비밀번호·인증서 비밀번호는 저장 0 — CODEF 공개키 RSA 암호화 후 전송만(카드와 같음). 로그에 계좌번호는 끝 4자리"
  - "외부 HTTP 는 시험에서 global.fetch 목 — 실제 호출 0회"
  - "새 문구 키는 ko.json 에만(D3) / 파일 wc -l 199 이하 / ₩ 금지"
open:
  - none
design:
  - docs/design/hometax-vat/
---

# HTAX-1 — 팝빌 홈택스 수집·카드 매입 집계 서버

## 할 일 (SPEC §2~§6) — 선행 HTAX-0, TI-3(팝빌 공급자 factory)
`HometaxCollectProvider`(팝빌·목), 수집 작업·폴링·결정적 저장, 인증서 등록 확인·팝업 URL, 카드 매입 집계, provider 값 읽기 시 변환. 팝빌 API 경로·필드는 팝빌 문서로 확인(목 시험만, 실제 호출 0).

## 공통
- `design:` 4문서 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지. 키 없으면 가짜 성공 금지(PROVIDER_NOT_CONFIGURED).
- M 배치 완료 조건: verify exit 0 + FLOW 핵심 경로 스크린샷(키 없음 경로 + 목 응답 경로).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(vat): HTAX-1 팝빌 홈택스 세금계산서·현금영수증 수집과 카드 매입 집계(엑셀과 같은 중복 키)`
