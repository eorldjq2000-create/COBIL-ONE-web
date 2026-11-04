---
intent: ADDON-2 — 연동 옵션 구독 화면·수동 안내
risk: medium
owns:
  - "src/app/[lang]/settings/billing/**"
  - "src/components/billing/**"
  - "src/app/[lang]/finance/bank/**"
  - "src/app/[lang]/finance/vat/**"
  - src/locales/ko.json
  - REPORT_ADDON-2.md
verify: NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit -p . && npx eslint --ext .ts,.tsx --max-warnings 0 src/app/[lang]/settings/billing src/components/billing && node scripts/check_i18n.js && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx vitest run src/components/billing
attempt: 1
prior_failure:
  - "비밀번호·인증서 비밀번호는 저장 0 — CODEF 공개키 RSA 암호화 후 전송만(카드와 같음). 로그에 계좌번호는 끝 4자리"
  - "외부 HTTP 는 시험에서 global.fetch 목 — 실제 호출 0회"
  - "새 문구 키는 ko.json 에만(D3) / 파일 wc -l 199 이하 / ₩ 금지"
open:
  - none
design:
  - docs/design/integration-addons/
---

# ADDON-2 — 연동 옵션 구독 화면·수동 안내

## 할 일 (SPEC §4) — 선행 ADDON-1. 옵션 카드(계좌 수 선택), 옵션 없음 상태 문구·링크(은행·부가세 화면).

## 공통
- `design:` 4문서 먼저. 포그라운드만, 하위 에이전트·push 금지, owns 밖 수정 금지. 키 없으면 가짜 성공 금지(PROVIDER_NOT_CONFIGURED).
- M 배치 완료 조건: verify exit 0 + FLOW 핵심 경로 스크린샷(키 없음 경로 + 목 응답 경로).
- 커밋 `git -c core.hooksPath=/dev/null commit -m "<제목>"`, REPORT_<ID>.md.

커밋 제목: `feat(billing): ADDON-2 연동 옵션 구독 화면·옵션 없음 수동 안내`
